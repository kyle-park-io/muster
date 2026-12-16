import { beforeEach, describe, expect, it, vi } from "vitest";

const runCommand = vi.fn();
vi.mock("../command.js", () => ({
  runCommand: (...args: unknown[]) => runCommand(...args),
  commandError: () => "error",
}));

const { SystemdAdapter } = await import("./systemd.js");

const ok = (stdout: string) => ({ stdout, stderr: "", exitCode: 0 });

describe("SystemdAdapter.collect", () => {
  beforeEach(() => runCommand.mockReset());

  it("꺼서 메모리에서 내려간 타이머도 유닛 파일 목록에서 읽어 꺼짐으로 보인다", async () => {
    runCommand.mockImplementation(async (_command: string, args: string[] = []) => {
      if (args.includes("list-timers")) {
        return ok(JSON.stringify([{ next: 1, last: 1, unit: "on.timer", activates: "on.service" }]));
      }
      if (args.includes("list-unit-files")) {
        return ok(JSON.stringify([
          { unit_file: "on.timer", state: "enabled" },
          { unit_file: "off.timer", state: "disabled" },
          { unit_file: "fixed.timer", state: "static" },
        ]));
      }
      if (args.includes("show") && args.includes("on.timer")) {
        return ok([
          "Id=on.timer\nUnitFileState=enabled\nActiveState=active\nFragmentPath=/home/k/.config/systemd/user/on.timer\nUnit=on.service",
          "Id=off.timer\nUnitFileState=disabled\nActiveState=inactive\nFragmentPath=/home/k/.config/systemd/user/off.timer\nUnit=off-job.service",
        ].join("\n\n"));
      }
      return ok("Id=on.service\nResult=success\n\nId=off-job.service\nResult=success");
    });

    const { schedules } = await new SystemdAdapter("user", "wsl").collect();

    expect(schedules.map((s) => [s.name, s.state, s.enabled])).toEqual([
      ["on", "idle", true],
      ["off", "paused", false],
    ]);
    expect(schedules[1]?.metadata).toMatchObject({
      service: "off-job.service",
      fragmentPath: "/home/k/.config/systemd/user/off.timer",
    });
  });

  it("유닛 파일 목록을 읽지 못해도 메모리의 타이머는 보인다", async () => {
    runCommand.mockImplementation(async (_command: string, args: string[] = []) => {
      if (args.includes("list-timers")) {
        return ok(JSON.stringify([{ next: 1, last: 1, unit: "on.timer", activates: "on.service" }]));
      }
      if (args.includes("list-unit-files")) return { stdout: "", stderr: "unknown option", exitCode: 1 };
      return ok("Id=on.timer\nUnitFileState=enabled");
    });

    const { schedules } = await new SystemdAdapter("user", "wsl").collect();

    expect(schedules.map((s) => s.name)).toEqual(["on"]);
  });

  it("다시 시작한 뒤 한 번도 실행되지 않은 서비스의 기본값 Result=success는 결과를 모름으로 보인다", async () => {
    // 2026-12-16 user manager가 04:18에 다시 시작한 뒤 herald-translate-check.service 는 실행 기록
    // (ExecMainStartTimestamp)이 비었는데 Result=success 였다. 12-04부터 실패하던 herald-health 도 같은 까닭으로 성공으로 보였다.
    runCommand.mockImplementation(async (_command: string, args: string[] = []) => {
      if (args.includes("list-timers")) {
        return ok(JSON.stringify([
          { next: 1, last: 1, unit: "ran.timer", activates: "ran.service" },
          { next: 1, last: 1, unit: "fresh.timer", activates: "fresh.service" },
          { next: 1, last: 1, unit: "broke.timer", activates: "broke.service" },
        ]));
      }
      if (args.includes("list-unit-files")) return ok("[]");
      if (args.includes("show") && args.includes("ran.timer")) {
        return ok(["ran", "fresh", "broke"].map((n) => `Id=${n}.timer\nUnitFileState=enabled\nActiveState=active\nUnit=${n}.service`).join("\n\n"));
      }
      return ok([
        "Id=ran.service\nResult=success\nExecMainStartTimestamp=Wed 2026-12-16 07:10:00 KST",
        "Id=fresh.service\nResult=success\nExecMainStartTimestamp=",
        "Id=broke.service\nResult=failed\nExecMainStartTimestamp=Wed 2026-12-16 07:10:00 KST",
      ].join("\n\n"));
    });

    const { schedules } = await new SystemdAdapter("user", "wsl").collect();

    expect(schedules.map((s) => [s.name, s.lastResult])).toEqual([
      ["ran", "success"],
      ["fresh", "unknown"],
      ["broke", "failure"],
    ]);
  });
});
