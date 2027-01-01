// 예제 저장소. script/setup이 .work/examples/에 만들고, 예제 모드의 가짜 실행기(runner.ts)가 읽고 고친다.
// 어댑터가 부르는 밖의 명령(systemctl, journalctl, crontab, powershell.exe, wslpath)이 돌려줄 값을 담는다.
// 화면은 진짜 어댑터가 이 값을 읽어 만든 응답을 받으므로, 어댑터의 읽는 코드와 판단(꺼짐, 실패, 조회 전용)이 그대로 실행된다.
// 시각은 넣는 순간에서 거꾸로 세고 난수는 쓰지 않는다. 몇 번을 넣어도 같은 모양이다.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pausedCronLine } from "../adapters/cron.js";
import type { WindowsTask, WindowsTrigger } from "../adapters/windows.js";

export type ExampleKind = "examples" | "empty" | "failing";

export interface ExampleUnit {
  timer: string;
  service: string;
  description: string;
  // OnCalendar 값. 없으면 monotonic(OnUnitActiveSec 같은 값)을 쓴다.
  calendar?: string;
  monotonic?: string;
  unitFileState: "enabled" | "disabled" | "static";
  // list-timers는 메모리에 올라온 타이머만 보인다. 꺼서 내려간 타이머는 false로 두어 list-unit-files로만 보이게 한다.
  loaded: boolean;
  result: "success" | "failed" | "";
  execStart: string;
  nextRun: string | null;
  lastRun: string | null;
  fragmentPath: string;
  // journalctl이 돌려줄 줄. error를 주면 journalctl이 그 문구로 실패한다.
  journal: string[] | { error: string };
  // 이 문구를 주면 지금 실행(start)이 그 문구로 실패한다.
  failStart?: string;
  // 이 문구를 주면 켜기(enable --now)가 그 문구로 실패한다.
  failEnable?: string;
}

// 켜 두는 서비스. 상태 값은 systemctl show가 찍는 그대로다.
export interface ExampleService {
  unit: string;
  description: string;
  unitFileState: "enabled" | "disabled";
  activeState: "active" | "inactive" | "failed" | "activating";
  subState: string;
  execStart: string;
  startedAt: string | null;
  // 주소의 포트가 연결을 받는지. 예제 모드는 진짜 포트에 연결하지 않고 이 값을 돌려준다.
  answering: boolean;
  fragmentPath: string;
  journal: string[];
  // 이 문구를 주면 켜기가 그 문구로 실패한다.
  failEnable?: string;
}

export interface ExampleCommandOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface ExampleStore {
  // 예제 저장소라는 표시. 예제 모드는 이 값이 없는 파일을 읽지 않는다.
  muster: "examples";
  version: 1;
  kind: ExampleKind;
  seededAt: string;
  // 값을 주면 그 명령이 그 문구로 실패한다(명령을 찾지 못함, 버스 연결 실패, 시간 초과).
  faults: {
    systemdUser?: string;
    systemdSystem?: string;
    crontab?: string;
    powershell?: string;
  };
  systemd: { user: ExampleUnit[]; system: ExampleUnit[]; services: ExampleService[] };
  // null이면 crontab -l이 「no crontab for example」로 끝난다(등록된 cron이 없는 상태).
  crontab: string | null;
  // cron 「지금 실행」이 돌려줄 값. 명령은 실행하지 않는다. 없는 명령은 성공으로 본다.
  cronRuns: Record<string, ExampleCommandOutput>;
  windows: {
    currentUser: string;
    // GetFolderPath('UserProfile')가 돌려줄 Windows 경로와 wslpath가 바꿀 WSL 경로(저장소 폴더 기준 상대 경로).
    profile: string;
    profileDir: string;
    tasks: WindowsTask[];
    // 켜기, 끄기, 실행이 「Access is denied」로 실패하는 작업 이름.
    deniedTasks: string[];
  };
}

export const STORE_FILE = "store.json";
export const LOCAL_HOME = "wsl-home";
export const WINDOWS_HOME = "windows-home";

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function unit(base: Omit<ExampleUnit, "service" | "loaded"> & Partial<ExampleUnit>): ExampleUnit {
  return {
    service: base.timer.replace(/\.timer$/, ".service"),
    loaded: base.unitFileState !== "disabled",
    ...base,
  };
}

function journal(service: string, now: number, lines: [number, string][]): string[] {
  return lines.map(([ago, text]) => `${iso(now - ago).replace(/\.\d{3}Z$/, "+0000")} example-host ${service.replace(/\.service$/, "")}[${4000 + Math.round(ago / minute)}]: ${text}`);
}

function userUnits(now: number): ExampleUnit[] {
  const home = "/home/example/.config/systemd/user";
  return [
    unit({
      timer: "example-backup.timer",
      description: "Back up the example notes folder every night",
      calendar: "*-*-* 03:00:00",
      unitFileState: "enabled",
      result: "success",
      execStart: "/home/example/bin/example-backup.sh --target /home/example/backups",
      nextRun: iso(now + 20 * minute),
      lastRun: iso(now - 23 * hour - 40 * minute),
      fragmentPath: `${home}/example-backup.timer`,
      journal: journal("example-backup.service", now, [
        [23 * hour + 40 * minute, "Starting Back up the example notes folder..."],
        [23 * hour + 39 * minute, "copied 128 files (42 MB) to /home/example/backups/2026-11"],
        [23 * hour + 39 * minute, "Finished Back up the example notes folder."],
      ]),
    }),
    unit({
      timer: "example-sync-notes.timer",
      description: "Sync example notes every 15 minutes",
      monotonic: "OnUnitActiveSec=15min",
      unitFileState: "enabled",
      result: "success",
      execStart: "/usr/bin/rsync -a /home/example/notes/ /home/example/sync/notes/",
      nextRun: iso(now + 7 * minute),
      lastRun: iso(now - 8 * minute),
      fragmentPath: `${home}/example-sync-notes.timer`,
      journal: journal("example-sync-notes.service", now, [
        [8 * minute, "Starting Sync example notes..."],
        [8 * minute, "Finished Sync example notes."],
      ]),
    }),
    unit({
      timer: "example-report.timer",
      description: "Build the example weekly report (last run failed)",
      calendar: "Mon *-*-* 09:00:00",
      unitFileState: "enabled",
      result: "failed",
      execStart: "/home/example/bin/example-report.sh",
      nextRun: iso(now + 50 * minute),
      lastRun: iso(now - 10 * minute),
      fragmentPath: `${home}/example-report.timer`,
      journal: journal("example-report.service", now, [
        [10 * minute, "Starting Build the example weekly report..."],
        [10 * minute, "example-report.sh: line 12: /home/example/data/report.csv: No such file or directory"],
        [10 * minute, "example-report.service: Main process exited, code=exited, status=1/FAILURE"],
        [10 * minute, "example-report.service: Failed with result 'exit-code'."],
      ]),
      failStart: "Job for example-report.service failed because the control process exited with error code.\nSee \"systemctl --user status example-report.service\" and \"journalctl --user -xeu example-report.service\" for details.",
    }),
    unit({
      timer: "example-cleanup.timer",
      description: "Delete example cache files older than 30 days (turned off)",
      calendar: "*-*-* 04:30:00",
      unitFileState: "disabled",
      result: "success",
      execStart: "/usr/bin/find /home/example/.cache/example -mtime +30 -delete",
      nextRun: null,
      lastRun: iso(now - 3 * day),
      fragmentPath: `${home}/example-cleanup.timer`,
      journal: journal("example-cleanup.service", now, [[3 * day, "Finished Delete example cache files."]]),
    }),
    unit({
      timer: "example-archive.timer",
      description: "Archive example logs (its service file is missing, so turning it on fails)",
      calendar: "*-*-01 05:00:00",
      unitFileState: "disabled",
      result: "",
      execStart: "",
      nextRun: null,
      lastRun: null,
      fragmentPath: `${home}/example-archive.timer`,
      journal: [],
      failEnable: "Failed to start example-archive.timer: Unit example-archive.service not found.",
    }),
    unit({
      timer: "example-check-every-repository-in-the-workspace-for-stale-branches-and-unpushed-commits.timer",
      description: "Check every example repository in the workspace for stale branches, unpushed commits and uncommitted files, then write a summary to the example notes folder",
      calendar: "*-*-* 08,12,16,20:15:00",
      unitFileState: "enabled",
      result: "success",
      execStart: "/home/example/bin/example-check-repositories.sh --workspace /home/example/code --stale-after-days 30 --summary /home/example/notes/repository-summary.md --skip-archived --include-worktrees",
      nextRun: iso(now + 2 * hour + 5 * minute),
      lastRun: iso(now - 1 * hour - 55 * minute),
      fragmentPath: `${home}/example-check-every-repository-in-the-workspace-for-stale-branches-and-unpushed-commits.timer`,
      journal: [],
    }),
  ];
}

// 켜짐, 켜졌지만 주소가 응답하지 않음, 되풀이해 실패, 꺼짐, 켜기 실패, Muster 자신을 하나씩 둔다.
function userServices(now: number): ExampleService[] {
  const service = (s: Partial<ExampleService> & Pick<ExampleService, "unit" | "description">): ExampleService => ({
    unitFileState: "enabled",
    activeState: "active",
    subState: "running",
    execStart: `/home/example/bin/${s.unit.replace(/\.service$/, "")}`,
    startedAt: iso(now - 2 * day),
    answering: true,
    fragmentPath: `/home/example/.config/systemd/user/${s.unit}`,
    journal: [],
    ...s,
  });
  return [
    service({
      unit: "example-calendar.service",
      description: "Example calendar (127.0.0.1:24801)",
      journal: journal("example-calendar.service", now, [[2 * day, "Started Example calendar."], [2 * day, "listening on 127.0.0.1:24801"]]),
    }),
    service({
      unit: "example-video-uploads.service",
      description: "Example video uploads (127.0.0.1:24802)",
      startedAt: iso(now - 3 * minute),
      answering: false,
      journal: journal("example-video-uploads.service", now, [[3 * minute, "Started Example video uploads."]]),
    }),
    service({
      unit: "example-notes.service",
      description: "Example notes (localhost:24803)",
      activeState: "activating",
      subState: "auto-restart",
      startedAt: iso(now - minute),
      answering: false,
      journal: journal("example-notes.service", now, [
        [minute, "Error: Cannot find module '/home/example/notes/server.js'"],
        [minute, "example-notes.service: Failed with result 'exit-code'."],
      ]),
    }),
    service({
      unit: "example-gallery.service",
      description: "Example gallery (127.0.0.1:24804)",
      unitFileState: "disabled",
      activeState: "inactive",
      subState: "dead",
      startedAt: null,
      answering: false,
    }),
    service({
      unit: "example-recipes.service",
      description: "Example recipes without an address",
      unitFileState: "disabled",
      activeState: "inactive",
      subState: "dead",
      startedAt: null,
      failEnable: "Failed to start example-recipes.service: Unit example-recipes.service has a bad unit file setting.",
    }),
    service({ unit: "muster.service", description: "muster local API (127.0.0.1:4331)" }),
  ];
}

function systemUnits(now: number): ExampleUnit[] {
  const denied = { error: "No journal files were opened due to insufficient permissions." };
  return [
    unit({
      timer: "example-system-backup.timer",
      description: "Back up example system settings",
      calendar: "*-*-* 02:00:00",
      unitFileState: "enabled",
      result: "success",
      execStart: "/usr/local/bin/example-system-backup",
      nextRun: iso(now + 5 * hour),
      lastRun: iso(now - 19 * hour),
      fragmentPath: "/etc/systemd/system/example-system-backup.timer",
      journal: denied,
    }),
    unit({
      timer: "example-package-refresh.timer",
      description: "Refresh example package lists (installed by a package)",
      calendar: "*-*-* 06,18:00",
      unitFileState: "static",
      result: "success",
      execStart: "/usr/lib/example/package-refresh",
      nextRun: iso(now + 3 * hour + 30 * minute),
      lastRun: iso(now - 8 * hour - 30 * minute),
      fragmentPath: "/usr/lib/systemd/system/example-package-refresh.timer",
      journal: denied,
    }),
    unit({
      timer: "example-system-scrub.timer",
      description: "Check example disks (last run failed)",
      calendar: "Sun *-*-* 01:00:00",
      unitFileState: "enabled",
      result: "failed",
      execStart: "/usr/local/bin/example-scrub",
      nextRun: iso(now + 4 * day),
      lastRun: iso(now - 3 * day),
      fragmentPath: "/etc/systemd/system/example-system-scrub.timer",
      journal: denied,
    }),
  ];
}

function crontab(): string {
  const paused = "0 6 * * 0 /home/example/bin/example-cron-weekly-digest.sh";
  return [
    "# Example crontab written by script/setup. Nothing here runs.",
    "MAILTO=\"\"",
    "*/30 * * * * /home/example/bin/example-cron-heartbeat.sh",
    "15 2 * * * /home/example/bin/example-cron-import.sh --source /home/example/data/inbox",
    pausedCronLine(paused),
    "@reboot /home/example/bin/example-cron-on-boot.sh",
    "",
  ].join("\n");
}

const daily = (time: string): WindowsTrigger => ({ Type: "MSFT_TaskDailyTrigger", StartBoundary: `2026-11-01T${time}:00`, Interval: null });

function windowsTasks(now: number): WindowsTask[] {
  const mine = "EXAMPLE-PC\\example";
  const task = (t: Partial<WindowsTask> & Pick<WindowsTask, "TaskName">): WindowsTask => ({
    TaskPath: "\\",
    State: "Ready",
    Enabled: true,
    UserId: mine,
    Author: mine,
    Actions: [{ Execute: "C:\\Example\\bin\\example.exe", Arguments: null }],
    Triggers: [daily("09:00")],
    NextRunTime: null,
    LastRunTime: null,
    LastTaskResult: null,
    ...t,
  });
  const tasks: WindowsTask[] = [
    task({
      TaskName: "example-windows-backup",
      Author: "Example backup",
      Actions: [{ Execute: "C:\\Example\\bin\\example-backup.exe", Arguments: "--target D:\\ExampleBackups" }],
      Triggers: [daily("21:00")],
      NextRunTime: iso(now + 3 * hour),
      LastRunTime: iso(now - 21 * hour),
      LastTaskResult: 0,
    }),
    task({
      TaskName: "example-windows-indexer",
      State: "Running",
      Author: "Example indexer (running now)",
      Triggers: [{ Type: "MSFT_TaskTimeTrigger", StartBoundary: "2026-11-01T00:00:00", Interval: "PT1H" }],
      NextRunTime: iso(now + 58 * minute),
      LastRunTime: iso(now - 2 * minute),
      LastTaskResult: 0,
    }),
    task({
      TaskName: "example-windows-photo-sync",
      State: "Disabled",
      Enabled: false,
      Author: "Example photo sync (turned off)",
      Triggers: [{ Type: "MSFT_TaskLogonTrigger", StartBoundary: null, Interval: null }],
      LastRunTime: iso(now - 6 * day),
      LastTaskResult: 0,
    }),
    task({
      TaskName: "example-windows-locked",
      Author: "Example task that Windows refuses to change",
      Triggers: [{ Type: "MSFT_TaskWeeklyTrigger", StartBoundary: "2026-11-02T07:30:00", Interval: null }],
      NextRunTime: iso(now + 2 * day),
      LastRunTime: iso(now - 5 * day),
      LastTaskResult: 1,
    }),
    task({
      TaskName: "example-other-user-task",
      UserId: "EXAMPLE-PC\\other-example",
      Author: "Another example user",
      Triggers: [{ Type: "MSFT_TaskBootTrigger", StartBoundary: null, Interval: null }],
      LastRunTime: iso(now - 2 * day),
      LastTaskResult: 0,
    }),
  ];
  // Microsoft와 시스템 작업은 많고 조회 전용이다. 목록이 길 때의 모양을 보이려고 18개를 넣는다.
  const kinds: (WindowsTrigger | null)[] = [
    daily("03:00"),
    { Type: "MSFT_TaskIdleTrigger", StartBoundary: null, Interval: null },
    { Type: "MSFT_TaskEventTrigger", StartBoundary: null, Interval: null },
    { Type: "MSFT_TaskMonthlyTrigger", StartBoundary: "2026-11-01T02:00:00", Interval: null },
    null,
    { Type: "MSFT_TaskTimeTrigger", StartBoundary: "2026-11-01T00:00:00", Interval: "PT6H" },
  ];
  for (let index = 1; index <= 18; index += 1) {
    const trigger = kinds[index % kinds.length];
    tasks.push(task({
      TaskName: `example-microsoft-task-${String(index).padStart(2, "0")}`,
      TaskPath: `\\Microsoft\\Windows\\ExampleMaintenance${index % 3 + 1}\\`,
      State: index % 7 === 0 ? "Disabled" : "Ready",
      Enabled: index % 7 !== 0,
      UserId: "SYSTEM",
      Author: "Microsoft Corporation",
      Actions: [{ Execute: "%windir%\\system32\\example-maintenance.exe", Arguments: `/task ${index}` }],
      Triggers: trigger ? [trigger] : null,
      NextRunTime: trigger && index % 7 !== 0 ? iso(now + (index + 1) * hour) : null,
      LastRunTime: iso(now - index * 5 * hour),
      LastTaskResult: index % 5 === 0 ? 2147942402 : 0,
    }));
  }
  return tasks;
}

function codexAutomation(name: string, prompt: string, rrule: string, status: string): string {
  return [`name = "${name}"`, `prompt = "${prompt}"`, `rrule = "${rrule}"`, `status = "${status}"`, ""].join("\n");
}

// 예제 저장소를 만든다. 폴더에 무엇이든 있으면 아무것도 쓰지 않고 실패한다(다른 데이터를 덮지 않으려고).
export function seedExamples(dir: string, kind: ExampleKind, now = Date.now()): ExampleStore {
  if (existsSync(dir) && readdirSync(dir).length > 0) {
    throw new Error(`${dir}에 이미 파일이 있어 예제를 넣지 않았습니다. 예제는 빈 폴더에만 넣습니다. script/setup은 .work/examples를 지운 뒤 다시 넣습니다.`);
  }
  mkdirSync(dir, { recursive: true });

  const store: ExampleStore = {
    muster: "examples",
    version: 1,
    kind,
    seededAt: iso(now),
    faults: {},
    systemd: { user: [], system: [], services: [] },
    crontab: null,
    cronRuns: {},
    windows: {
      currentUser: "EXAMPLE-PC\\example",
      profile: "C:\\Users\\example",
      profileDir: WINDOWS_HOME,
      tasks: [],
      deniedTasks: [],
    },
  };
  const localHome = join(dir, LOCAL_HOME);
  const windowsHome = join(dir, WINDOWS_HOME);

  if (kind === "examples") {
    store.systemd = { user: userUnits(now), system: systemUnits(now), services: userServices(now) };
    store.crontab = crontab();
    store.cronRuns["/home/example/bin/example-cron-import.sh --source /home/example/data/inbox"] = {
      exitCode: 1,
      stdout: "",
      stderr: "example-cron-import.sh: /home/example/data/inbox: No such file or directory",
    };
    store.windows.tasks = windowsTasks(now);
    store.windows.deniedTasks = ["example-windows-locked"];
    // WSL의 Codex에는 자동화 둘(하나는 꺼짐)과 읽지 못하는 폴더 하나, Claude는 폴더만 있다. Windows에는 둘 다 없다.
    const automations = join(localHome, ".codex", "automations");
    mkdirSync(join(automations, "example-weekly-review"), { recursive: true });
    writeFileSync(join(automations, "example-weekly-review", "automation.toml"), codexAutomation(
      "example-weekly-review",
      "Summarize what changed in the example repositories this week",
      "FREQ=WEEKLY;BYDAY=MO;BYHOUR=9;BYMINUTE=0",
      "active",
    ));
    mkdirSync(join(automations, "example-paused-digest"), { recursive: true });
    writeFileSync(join(automations, "example-paused-digest", "automation.toml"), codexAutomation(
      "example-paused-digest",
      "Write a daily digest of example notes",
      "FREQ=DAILY;BYHOUR=18;BYMINUTE=0",
      "paused",
    ));
    mkdirSync(join(automations, "example-without-file"), { recursive: true });
    mkdirSync(join(localHome, ".claude"), { recursive: true });
    mkdirSync(windowsHome, { recursive: true });
  } else if (kind === "empty") {
    // 모든 소스에 연결은 되지만 등록된 작업이 하나도 없다.
    for (const home of [localHome, windowsHome]) {
      mkdirSync(join(home, ".claude"), { recursive: true });
      mkdirSync(join(home, ".codex"), { recursive: true });
    }
  } else {
    // 모든 소스를 읽지 못한다. systemd가 없는 WSL, crontab이 없는 배포판, 응답하지 않는 Windows처럼.
    store.faults = {
      systemdUser: "Failed to connect to user scope bus via local transport: $DBUS_SESSION_BUS_ADDRESS and $XDG_RUNTIME_DIR not defined (consider using --machine=<user>@.host --user to connect to bus of other user)",
      systemdSystem: "System has not been booted with systemd as init system (PID 1). Can't operate.\nFailed to connect to bus: Host is down",
      crontab: "spawn crontab ENOENT",
      powershell: "powershell.exe 명령이 제한 시간을 초과했습니다.",
    };
  }

  writeFileSync(join(dir, STORE_FILE), `${JSON.stringify(store, null, 2)}\n`);
  return store;
}

export function readStore(dir: string): ExampleStore {
  const path = join(dir, STORE_FILE);
  if (!existsSync(path)) {
    throw new Error(`${path}가 없습니다. 예제 모드는 script/setup이 만든 예제 저장소만 읽습니다. script/server로 실행해 주세요.`);
  }
  const store = JSON.parse(readFileSync(path, "utf8")) as ExampleStore;
  if (store.muster !== "examples" || store.version !== 1) {
    throw new Error(`${path}는 예제 저장소가 아닙니다. 예제 모드는 script/setup이 만든 파일만 읽습니다.`);
  }
  return store;
}

export function writeStore(dir: string, store: ExampleStore): void {
  writeFileSync(join(dir, STORE_FILE), `${JSON.stringify(store, null, 2)}\n`);
}
