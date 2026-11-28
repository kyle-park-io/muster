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
});
