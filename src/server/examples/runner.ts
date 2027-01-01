// 예제 모드의 가짜 명령 실행기. 어댑터가 부르는 명령마다 진짜 도구와 같은 꼴의 출력을 예제 저장소(store.ts)에서 만든다.
// 켜기, 끄기, 실행은 저장소 파일만 고친다. 모르는 명령은 실행하지 않고 실패로 돌려준다.
import { join } from "node:path";
import type { CommandOptions, CommandResult, CommandRunner } from "../command.js";
import type { WindowsTaskPayload } from "../adapters/windows.js";
import { localUrl } from "../adapters/user-services.js";
import type { PortProbe } from "../port-probe.js";
import { readStore, writeStore, type ExampleService, type ExampleUnit } from "./store.js";

const ok = (stdout = ""): CommandResult => ({ stdout, stderr: "", exitCode: 0 });
const fail = (stderr: string, exitCode = 1): CommandResult => ({ stdout: "", stderr, exitCode });

function micros(value: string | null): number | null {
  return value ? new Date(value).getTime() * 1000 : null;
}

function showUnit(units: ExampleUnit[], name: string): string {
  const timer = units.find((item) => item.timer === name);
  if (timer) {
    const calendar = timer.calendar ? `{ OnCalendar=${timer.calendar} ; next_elapse=${timer.nextRun ?? "n/a"} }` : "";
    const monotonic = timer.monotonic ? `{ ${timer.monotonic} ; next_elapse=${timer.nextRun ?? "n/a"} }` : "";
    return [
      `Id=${timer.timer}`,
      `Description=${timer.description}`,
      "LoadState=loaded",
      `ActiveState=${timer.unitFileState === "disabled" ? "inactive" : "active"}`,
      `UnitFileState=${timer.unitFileState}`,
      `TimersCalendar=${calendar}`,
      `TimersMonotonic=${monotonic}`,
      `FragmentPath=${timer.fragmentPath}`,
      `Unit=${timer.service}`,
    ].join("\n");
  }
  const service = units.find((item) => item.service === name);
  if (service) {
    const exec = service.execStart
      ? `{ path=${service.execStart.split(" ")[0]} ; argv[]=${service.execStart} ; ignore_errors=no ; start_time=[n/a] ; stop_time=[n/a] ; pid=0 ; code=(null) ; status=0/0 }`
      : "";
    return [`Id=${service.service}`, `Result=${service.result}`, `ExecStart=${exec}`].join("\n");
  }
  return `Id=${name}\nLoadState=not-found`;
}

function showService(service: ExampleService): string {
  return [
    `Id=${service.unit}`,
    "TriggeredBy=",
    `Description=${service.description}`,
    "LoadState=loaded",
    `ActiveState=${service.activeState}`,
    `SubState=${service.subState}`,
    `FragmentPath=${service.fragmentPath}`,
    `UnitFileState=${service.unitFileState}`,
    "Type=simple",
    `ExecStart={ path=${service.execStart} ; argv[]=${service.execStart} ; ignore_errors=no }`,
    `ExecMainStartTimestamp=${service.startedAt ? `@${Math.floor(new Date(service.startedAt).getTime() / 1000)}` : ""}`,
  ].join("\n");
}

export function createExampleProbe(dir: string): PortProbe {
  return async (port) => readStore(dir).systemd.services.some((service) =>
    localUrl(service.description)?.port === port && service.answering);
}

function systemctl(dir: string, args: string[]): CommandResult {
  const user = args[0] === "--user";
  const rest = user ? args.slice(1) : args;
  const [verb, ...operands] = rest;
  const store = readStore(dir);
  const fault = user ? store.faults.systemdUser : store.faults.systemdSystem;
  if (fault) return fail(fault);
  const units = user ? store.systemd.user : store.systemd.system;
  const services = user ? store.systemd.services : [];
  const scope = user ? "--user " : "";

  if (verb === "list-timers") {
    return ok(JSON.stringify(units.filter((item) => item.loaded).map((item) => ({
      next: micros(item.nextRun),
      left: null,
      last: micros(item.lastRun) ?? 0,
      passed: null,
      unit: item.timer,
      activates: item.service,
    }))));
  }
  if (verb === "list-unit-files" && operands.includes("--type=service")) {
    return ok(JSON.stringify(services.map((item) => ({ unit_file: item.unit, state: item.unitFileState, preset: "enabled" }))));
  }
  if (verb === "list-unit-files") {
    return ok(JSON.stringify(units.map((item) => ({ unit_file: item.timer, state: item.unitFileState, preset: "enabled" }))));
  }
  if (verb === "show") {
    const names = operands.filter((item) => !item.startsWith("--"));
    return ok(`${names.map((name) => {
      const service = services.find((item) => item.unit === name);
      return service ? showService(service) : showUnit(units, name);
    }).join("\n\n")}\n`);
  }

  const target = operands.filter((item) => !item.startsWith("--"))[0] ?? "";
  if (verb === "start") {
    const item = units.find((unit) => unit.service === target);
    if (!item) return fail(`Failed to start ${target}: Unit ${target} not found.`, 5);
    const now = new Date();
    item.lastRun = now.toISOString();
    if (Array.isArray(item.journal)) {
      item.journal.push(`${now.toISOString().replace(/\.\d{3}Z$/, "+0000")} example-host ${item.service.replace(/\.service$/, "")}[9000]: ${item.failStart ? "Failed with result 'exit-code'." : `Finished ${item.description}.`}`);
    }
    item.result = item.failStart ? "failed" : "success";
    writeStore(dir, store);
    return item.failStart ? fail(item.failStart) : ok();
  }
  if (verb === "reset-failed") return ok();
  const service = services.find((item) => item.unit === target);
  if (service && (verb === "enable" || verb === "disable")) {
    if (verb === "enable" && service.failEnable) return fail(service.failEnable);
    const on = verb === "enable";
    Object.assign(service, {
      unitFileState: on ? "enabled" : "disabled",
      activeState: on ? "active" : "inactive",
      subState: on ? "running" : "dead",
      answering: on,
      startedAt: on ? new Date().toISOString() : service.startedAt,
    });
    writeStore(dir, store);
    return ok();
  }
  if (verb === "enable" || verb === "disable") {
    const item = units.find((unit) => unit.timer === target);
    if (!item) return fail(`Failed to ${verb} unit: Unit file ${target} does not exist.`);
    if (verb === "enable") {
      if (item.failEnable) {
        // 진짜 systemctl처럼 유닛 파일은 켜지지만 시작하지 못해 실패로 끝난다. 저장소는 그대로 둔다.
        return fail(item.failEnable, 5);
      }
      item.unitFileState = "enabled";
      item.loaded = true;
      item.nextRun = new Date(Date.now() + 60 * 60_000).toISOString();
    } else {
      item.unitFileState = "disabled";
      // 꺼서 멈춘 타이머는 메모리에서 내려가 list-timers에서 빠진다(d9e28cb에서 고친 경우).
      item.loaded = false;
      item.nextRun = null;
    }
    writeStore(dir, store);
    const path = item.fragmentPath;
    return { stdout: "", stderr: verb === "enable" ? `Created symlink ${path}.wants -> ${path}.` : `Removed "${path}".`, exitCode: 0 };
  }
  return fail(`예제 모드의 systemctl은 ${scope}${verb ?? ""}을 모릅니다.`);
}

function journalctl(dir: string, args: string[]): CommandResult {
  const store = readStore(dir);
  const user = args.includes("--user");
  if (user ? store.faults.systemdUser : store.faults.systemdSystem) return fail("No journal files were found.");
  const service = args[args.indexOf("-u") + 1];
  const running = user ? store.systemd.services.find((unit) => unit.unit === service) : undefined;
  if (running) return ok(running.journal.length ? `${running.journal.slice(-80).join("\n")}\n` : "");
  const item = (user ? store.systemd.user : store.systemd.system).find((unit) => unit.service === service);
  if (!item) return ok("-- No entries --\n");
  if (!Array.isArray(item.journal)) return fail(item.journal.error);
  return ok(item.journal.length ? `${item.journal.slice(-80).join("\n")}\n` : "");
}

function crontab(dir: string, args: string[], options: CommandOptions): CommandResult {
  const store = readStore(dir);
  if (store.faults.crontab) throw new Error(store.faults.crontab);
  if (args[0] === "-l") {
    return store.crontab === null ? fail("no crontab for example") : ok(store.crontab);
  }
  if (args[0] === "-") {
    store.crontab = options.input ?? "";
    writeStore(dir, store);
    return ok();
  }
  return fail(`예제 모드의 crontab은 ${args.join(" ")}을 모릅니다.`);
}

function shell(dir: string, args: string[]): CommandResult {
  // cron 「지금 실행」. 명령은 실행하지 않고 저장소에 적힌 결과를 돌려준다.
  const command = args[1] ?? "";
  const store = readStore(dir);
  return store.cronRuns[command] ?? ok("");
}

function unquote(value: string): string {
  return value.replaceAll("''", "'");
}

function powershell(dir: string, args: string[]): CommandResult {
  const store = readStore(dir);
  if (store.faults.powershell) throw new Error(store.faults.powershell);
  const script = args.at(-1) ?? "";
  if (script.includes("GetFolderPath('UserProfile')")) return ok(`\uFEFF${store.windows.profile}\r\n`);
  if (script.includes("Get-ScheduledTask |")) {
    const payload: WindowsTaskPayload = { CurrentUser: store.windows.currentUser, Tasks: store.windows.tasks };
    return ok(`${JSON.stringify(payload)}\r\n`);
  }
  const match = script.match(/(Start|Enable|Disable)-ScheduledTask -TaskName '((?:[^']|'')*)' -TaskPath '((?:[^']|'')*)'/);
  if (match) {
    const [, verb, rawName, rawPath] = match;
    const task = store.windows.tasks.find((item) => item.TaskName === unquote(rawName!) && item.TaskPath === unquote(rawPath!));
    if (!task) return fail(`${verb}-ScheduledTask : The system cannot find the file specified.`);
    if (store.windows.deniedTasks.includes(task.TaskName)) {
      return fail(`${verb}-ScheduledTask : Access is denied.\r\n    + CategoryInfo          : PermissionDenied: (PS_ScheduledTask:Root/Microsoft/...S_ScheduledTask) [${verb}-ScheduledTask], CimException`);
    }
    if (verb === "Start") {
      task.State = "Running";
      task.LastRunTime = new Date().toISOString();
      task.LastTaskResult = 0;
    } else {
      task.Enabled = verb === "Enable";
      task.State = task.Enabled ? "Ready" : "Disabled";
      task.NextRunTime = task.Enabled ? new Date(Date.now() + 60 * 60_000).toISOString() : null;
    }
    writeStore(dir, store);
    return ok();
  }
  return fail("예제 모드의 powershell.exe는 이 스크립트를 모릅니다.");
}

function wslpath(dir: string, args: string[]): CommandResult {
  const store = readStore(dir);
  if (args[0] === "-u" && args[1] === store.windows.profile) return ok(`${join(dir, store.windows.profileDir)}\n`);
  return fail(`wslpath: ${args.at(-1) ?? ""}: No such file or directory`);
}

export function createExampleRunner(dir: string): CommandRunner {
  return async (command, args, options) => {
    switch (command) {
      case "systemctl": return systemctl(dir, args);
      case "journalctl": return journalctl(dir, args);
      case "crontab": return crontab(dir, args, options);
      case "/bin/sh": return shell(dir, args);
      case "powershell.exe": return powershell(dir, args);
      case "wslpath": return wslpath(dir, args);
      default:
        // 예제 모드에서 진짜 명령으로 넘어가는 길은 없다. 어댑터가 새 명령을 쓰면 여기에 더한다.
        throw new Error(`예제 모드는 ${command} 명령을 흉내 내지 않습니다. src/server/examples/runner.ts에 더해 주세요.`);
    }
  };
}
