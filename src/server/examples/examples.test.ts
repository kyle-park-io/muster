// 예제 저장소가 화면이 가르는 상태를 모두 만드는지 확인한다. 화면에 상태를 더하면 여기에 더하고 store.ts도 고친다.
// 진짜 어댑터와 진짜 API(buildApp)에 가짜 실행기만 끼워 실행한다. 진짜 명령이 실행되면 spawn 가짜가 실패시킨다.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { LogsResponse, OverviewResponse, ScheduleItem } from "../../shared/types.js";

vi.mock("node:child_process", () => ({
  spawn: () => {
    throw new Error("예제 시험에서 진짜 명령을 실행하려 했습니다.");
  },
}));

const { createAdapters } = await import("../adapters/index.js");
const { buildApp } = await import("../app.js");
const { setCommandRunner } = await import("../command.js");
const { setPortProbe } = await import("../port-probe.js");
const { createExampleProbe, createExampleRunner } = await import("./runner.js");
const { EXAMPLE_HOSTNAME, EXAMPLE_PLATFORM, startExampleMode } = await import("./mode.js");
const { LOCAL_HOME, seedExamples } = await import("./store.js");
type Kind = "examples" | "empty" | "failing";

const dirs: string[] = [];
let app: FastifyInstance | null = null;

afterEach(async () => {
  await app?.close();
  app = null;
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function start(kind: Kind) {
  const dir = join(mkdtempSync(join(tmpdir(), "muster-examples-")), "examples");
  dirs.push(dirname(dir));
  seedExamples(dir, kind);
  setCommandRunner(createExampleRunner(dir));
  setPortProbe(createExampleProbe(dir));
  app = await buildApp({
    adapters: createAdapters(EXAMPLE_PLATFORM, join(dir, LOCAL_HOME)),
    platform: EXAMPLE_PLATFORM,
    hostname: EXAMPLE_HOSTNAME,
    port: 4331,
    logger: false,
  });
  const current = app;
  const overview = async () => (await current.inject({ url: "/api/overview" })).json() as OverviewResponse;
  const logs = async (id: string) => (await current.inject({ url: `/api/schedules/${encodeURIComponent(id)}/logs` })).json() as LogsResponse;
  const act = async (id: string, action: string) => {
    const response = await current.inject({
      method: "POST",
      url: `/api/schedules/${encodeURIComponent(id)}/actions`,
      headers: { "content-type": "application/json", origin: "http://127.0.0.1:4331" },
      payload: { action },
    });
    return { status: response.statusCode, ...(response.json() as { ok: boolean; message: string }) };
  };
  return { dir, overview, logs, act };
}

function byName(schedules: ScheduleItem[], name: string): ScheduleItem {
  const item = schedules.find((schedule) => schedule.name === name);
  if (!item) throw new Error(`예제에 ${name}이 없다: ${schedules.map((schedule) => schedule.name).join(", ")}`);
  return item;
}

describe("예제 데이터", () => {
  it("기본 예제가 소스 상태, 작업 상태, 범위, 긴 목록을 모두 만든다", async () => {
    const { overview } = await start("examples");
    const data = await overview();

    // kyle-dev-portal(schedule-relay의 from_muster)이 읽는 응답 꼴을 바꾸지 않는다.
    expect(Object.keys(data).sort()).toEqual(["generatedAt", "hostname", "platform", "platforms", "schedules", "sources", "timezone"]);
    expect(data.hostname).toBe("example-host");
    expect(data.platforms.map((item) => item.id)).toEqual(["windows", "wsl"]);

    const status = Object.fromEntries(data.sources.map((source) => [`${source.id}:${source.environment}`, source.status]));
    expect(status).toEqual({
      "windows-task:windows": "connected",
      "systemd-user:wsl": "connected",
      "systemd-system:wsl": "connected",
      "cron:wsl": "connected",
      "claude:windows": "unavailable",
      "codex:windows": "unavailable",
      "claude:wsl": "empty",
      "codex:wsl": "connected",
    });

    const schedules = data.schedules;
    const states = new Set(schedules.map((item) => item.state));
    for (const state of ["running", "idle", "paused", "failed"]) expect(states, `작업 상태 ${state}`).toContain(state);
    const scopes = new Set(schedules.map((item) => item.scope));
    for (const scope of ["user", "system", "windows", "agent"]) expect(scopes, `범위 ${scope}`).toContain(scope);
    for (const source of ["windows-task", "systemd-user", "systemd-system", "cron", "codex"]) {
      expect(schedules.some((item) => item.source === source), `소스 ${source}의 작업`).toBe(true);
    }
    expect(schedules.some((item) => item.controllable)).toBe(true);
    expect(schedules.some((item) => !item.controllable && item.source === "windows-task")).toBe(true);
    expect(schedules.some((item) => item.nextRun === null)).toBe(true);
    expect(schedules.some((item) => item.enabled && item.nextRun && new Date(item.nextRun).getTime() > Date.now())).toBe(true);
    expect(schedules.some((item) => item.command === "")).toBe(true);
    expect(schedules.length).toBeGreaterThan(30);
    expect(Math.max(...schedules.map((item) => item.name.length))).toBeGreaterThan(60);
    expect(Math.max(...schedules.map((item) => item.command.length))).toBeGreaterThan(150);

    // 꺼서 메모리에서 내려간 타이머도 목록에 남고, 포털이 쓰는 타이머 파일 위치가 있다.
    expect(byName(schedules, "example-cleanup")).toMatchObject({ state: "paused", enabled: false });
    expect(byName(schedules, "example-system-backup").metadata.fragmentPath).toBe("/etc/systemd/system/example-system-backup.timer");
    expect(byName(schedules, "example-paused-digest")).toMatchObject({ state: "paused", source: "codex" });
  });

  it("켜 두는 서비스가 켜짐, 응답 없음, 실패, 꺼짐을 모두 만들고, 켜기와 끄기가 상태를 바꾼다", async () => {
    const { overview, act } = await start("examples");
    const services = async () => Object.fromEntries((await overview()).schedules
      .filter((item) => item.service)
      .map((item) => [item.name, [item.state, item.service!.answering, item.controllable]]));
    expect(await services()).toEqual({
      "example-calendar": ["running", true, true],
      "example-video-uploads": ["running", false, true],
      "example-notes": ["failed", null, true],
      "example-gallery": ["paused", null, true],
      "example-recipes": ["paused", null, true],
      muster: ["running", true, false],
    });
    const id = (name: string) => `systemd-user:wsl:${name}.service`;
    expect(await act(id("example-gallery"), "enable")).toMatchObject({ status: 200, message: "example-gallery.service를 켰습니다." });
    expect(await act(id("example-notes"), "disable")).toMatchObject({ status: 200 });
    expect((await act(id("example-recipes"), "enable")).message).toContain("bad unit file setting");
    expect((await act(id("muster"), "disable")).message).toContain("이 화면을 내주는 서비스");
    expect((await act(id("example-calendar"), "run")).message).toContain("지금 실행이 없습니다");
    expect((await act(id("dbus"), "disable")).message).toContain("사람이 설치한 켜 두는 서비스가 아니라서");
    expect(await services()).toMatchObject({ "example-gallery": ["running", true, true], "example-notes": ["paused", null, true] });
  });

  it("로그가 있는 작업, 빈 작업, 권한이 없어 읽지 못하는 작업을 만든다", async () => {
    const { overview, logs } = await start("examples");
    const schedules = (await overview()).schedules;

    const backup = await logs(byName(schedules, "example-backup").id);
    expect(backup.available).toBe(true);
    expect(backup.lines.length).toBeGreaterThan(1);
    const long = schedules.find((item) => item.name.startsWith("example-check-every-repository"))!;
    expect(await logs(long.id)).toMatchObject({ available: false, message: "표시할 로그가 없습니다." });
    expect(await logs(byName(schedules, "example-system-backup").id)).toMatchObject({
      available: false,
      message: "No journal files were opened due to insufficient permissions.",
    });
    expect((await logs(schedules.find((item) => item.source === "cron")!.id)).available).toBe(false);
  });

  it("켜기, 끄기, 실행은 예제 저장소만 바꾸고, 실패와 거절의 이유를 돌려준다", async () => {
    const { overview, act } = await start("examples");
    let schedules = (await overview()).schedules;

    expect(await act(byName(schedules, "example-cleanup").id, "enable")).toMatchObject({ status: 200, message: "example-cleanup.timer를 켰습니다." });
    expect(await act(byName(schedules, "example-backup").id, "disable")).toMatchObject({ status: 200 });
    expect(await act(byName(schedules, "example-sync-notes").id, "run")).toMatchObject({ status: 200 });
    schedules = (await overview()).schedules;
    expect(byName(schedules, "example-cleanup")).toMatchObject({ state: "idle", enabled: true });
    expect(byName(schedules, "example-backup")).toMatchObject({ state: "paused", enabled: false });

    // 명령 실패
    const report = await act(byName(schedules, "example-report").id, "run");
    expect(report.status).toBe(400);
    expect(report.message).toContain("example-report.service failed");
    expect((await act(byName(schedules, "example-archive").id, "enable")).message).toContain("example-archive.service not found");
    // 권한: 시스템 timer와 남의 Windows 작업은 조회 전용이고, Windows가 거절하는 작업도 있다.
    expect(await act(byName(schedules, "example-system-backup").id, "run")).toMatchObject({ status: 400, message: "시스템 timer는 조회 전용입니다." });
    expect((await act(byName(schedules, "example-microsoft-task-01").id, "disable")).message).toBe("Microsoft 또는 시스템 작업은 조회 전용입니다.");
    expect((await act(byName(schedules, "example-windows-locked").id, "run")).message).toContain("Access is denied.");
    expect((await act(byName(schedules, "example-weekly-review").id, "run")).message).toBe("Codex 스케줄은 현재 조회 전용입니다.");

    // Windows와 cron
    expect(await act(byName(schedules, "example-windows-photo-sync").id, "enable")).toMatchObject({ status: 200 });
    const cron = schedules.filter((item) => item.source === "cron");
    expect(cron.map((item) => item.enabled)).toEqual([true, true, false, true]);
    expect(await act(cron[0]!.id, "disable")).toMatchObject({ status: 200, message: "cron 작업을 껐습니다." });
    expect(await act(cron[2]!.id, "enable")).toMatchObject({ status: 200, message: "cron 작업을 켰습니다." });
    expect((await act(cron[1]!.id, "run")).message).toContain("No such file or directory");
    schedules = (await overview()).schedules;
    expect(byName(schedules, "example-windows-photo-sync").enabled).toBe(true);
    expect(schedules.filter((item) => item.source === "cron").map((item) => item.enabled)).toEqual([false, true, true, true]);
  });

  it("--empty는 모든 소스에 연결되지만 작업이 하나도 없는 상태를 만든다", async () => {
    const data = await (await start("empty")).overview();
    expect(data.schedules).toEqual([]);
    expect(new Set(data.sources.map((source) => source.status))).toEqual(new Set(["empty"]));
    expect(data.sources).toHaveLength(8);
  });

  it("--failing은 모든 소스를 읽지 못한 상태를 만들고, 소스마다 이유를 돌려준다", async () => {
    const data = await (await start("failing")).overview();
    expect(data.schedules).toEqual([]);
    const status = Object.fromEntries(data.sources.map((source) => [`${source.id}:${source.environment}`, source.status]));
    expect(status).toMatchObject({
      "windows-task:windows": "error",
      "systemd-user:wsl": "error",
      "systemd-system:wsl": "error",
      "cron:wsl": "error",
      "claude:windows": "unavailable",
      "claude:wsl": "unavailable",
    });
    // 없는 것은 정상 상태의 하나다. 소스마다 무엇이 없고 어떻게 채우는지 쓴다.
    const message = Object.fromEntries(data.sources.map((source) => [`${source.id}:${source.environment}`, source.message]));
    expect(message["systemd-user:wsl"]).toContain("로그인한 사용자로 Muster를 실행해 주세요");
    expect(message["systemd-system:wsl"]).toContain("[boot] systemd=true");
    expect(message["cron:wsl"]).toContain("cron 패키지");
    expect(message["windows-task:windows"]).toContain("45초 안에 답하지 않아");
    expect(message["claude:windows"]).toContain("Windows 사용자 폴더를 찾지 못해");
    expect(message["codex:wsl"]).toContain("폴더가 생기고, 그때부터 읽습니다");
  });

  it("파일이 있는 폴더에는 넣지 않고, 진짜 muster의 포트로는 켜지 않는다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "muster-examples-"));
    dirs.push(dir);
    writeFileSync(join(dir, "keep.txt"), "real data");
    expect(() => seedExamples(dir, "examples")).toThrow("이미 파일이 있어");
    expect(() => startExampleMode(dir, 4318)).toThrow("4318");
    expect(() => startExampleMode(dir, 4331)).toThrow("store.json가 없습니다");
  });
});
