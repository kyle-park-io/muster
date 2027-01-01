import type {
  EnvironmentId,
  LogsResponse,
  ScheduleAction,
  ScheduleItem,
  SourceId,
} from "../../shared/types.js";
import { commandError, isMissingCommand, runCommand } from "../command.js";
import type { AdapterSnapshot, SchedulerAdapter } from "./types.js";
import {
  isLongRunning,
  SELF_UNIT,
  SERVICE_PROPERTIES,
  serviceInfo,
  serviceState,
  startedAt,
  type UnitProperties,
} from "./user-services.js";

interface TimerRow {
  next: number | null;
  last: number;
  unit: string;
  activates: string;
}

const UNIT_PATTERN = /^[A-Za-z0-9_.:@\\-]+\.(timer|service)$/;

function toIso(microseconds: number | null | undefined): string | null {
  if (!microseconds) return null;
  const date = new Date(microseconds / 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseBlocks(output: string): Map<string, UnitProperties> {
  const result = new Map<string, UnitProperties>();
  for (const block of output.trim().split(/\n\s*\n/)) {
    const properties: UnitProperties = {};
    for (const line of block.split("\n")) {
      const separator = line.indexOf("=");
      if (separator < 0) continue;
      properties[line.slice(0, separator)] = line.slice(separator + 1);
    }
    if (properties.Id) result.set(properties.Id, properties);
  }
  return result;
}

function calendarLabel(properties: UnitProperties): string {
  const calendar = properties.TimersCalendar?.match(/OnCalendar=([^;}]*)/)?.[1]?.trim();
  if (calendar) return calendar;
  const monotonic = properties.TimersMonotonic?.match(/On\w+=([^;}]*)/)?.[1]?.trim();
  return monotonic || "systemd timer";
}

function execLabel(raw = ""): string {
  const argv = raw.match(/argv\[\]=([^;}]*)/)?.[1]?.trim();
  const path = raw.match(/path=([^;}]*)/)?.[1]?.trim();
  return argv || path || "";
}

// timer를 읽지 못한 이유와, 읽게 하려면 할 일.
function readFailure(error: unknown, user: boolean): string {
  const detail = error instanceof Error ? error.message : "";
  if (isMissingCommand(error)) {
    return "systemctl 명령이 없어 timer를 읽지 않았습니다. systemd를 쓰는 Linux나, /etc/wsl.conf에 [boot] systemd=true를 넣은 WSL에서 읽습니다.";
  }
  if (/not been booted with systemd/i.test(detail)) {
    return `systemd가 켜져 있지 않아 timer를 읽지 않았습니다. WSL이면 /etc/wsl.conf에 [boot] systemd=true를 넣고 Windows에서 wsl --shutdown을 실행한 뒤 WSL을 다시 열어 주세요. systemctl 오류: ${detail}`;
  }
  if (user && /user scope bus|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS/i.test(detail)) {
    return `사용자 systemd에 연결하지 못해 사용자 timer를 읽지 않았습니다. 로그인한 사용자로 Muster를 실행해 주세요. sudo로 실행하면 사용자 세션이 없습니다. systemctl 오류: ${detail}`;
  }
  return detail || "systemd를 읽지 못했습니다.";
}

function displayText(value: string): string {
  return value.replace(/[\u2013\u2014]/g, ":");
}

export class SystemdAdapter implements SchedulerAdapter {
  readonly id: SourceId;
  readonly environment: EnvironmentId;
  readonly key: string;
  private readonly user: boolean;

  constructor(scope: "user" | "system", environment: EnvironmentId) {
    this.user = scope === "user";
    this.id = this.user ? "systemd-user" : "systemd-system";
    this.environment = environment;
    this.key = `${this.id}:${environment}`;
  }

  private args(...args: string[]): string[] {
    return this.user ? ["--user", ...args] : args;
  }

  // 타이머가 부르는 서비스는 그 타이머의 행에 이미 있다. 타이머가 꺼져 있으면 TriggeredBy가 비어 이름으로도 뺀다.
  private async collectServices(timerServices: Set<string>): Promise<ScheduleItem[]> {
    if (!this.user) return [];
    const files = await runCommand(
      "systemctl",
      this.args("list-unit-files", "--type=service", "--no-pager", "--output=json"),
    );
    if (files.exitCode !== 0) return [];
    let names: string[];
    try {
      names = (JSON.parse(files.stdout) as { unit_file: string; state: string }[])
        .filter((file) => file.state === "enabled" || file.state === "disabled")
        .map((file) => file.unit_file)
        // 이름이 @로 끝나는 템플릿은 그대로 켤 수 없다.
        .filter((name) => UNIT_PATTERN.test(name) && !name.includes("@.") && !timerServices.has(name));
    } catch {
      return [];
    }
    if (!names.length) return [];
    const shown = await runCommand(
      "systemctl",
      this.args("show", ...names, "--timestamp=unix", SERVICE_PROPERTIES, "--no-pager"),
    );
    const units = [...parseBlocks(shown.stdout).entries()].filter(([, unit]) => isLongRunning(unit));
    return Promise.all(units.map(async ([name, unit]): Promise<ScheduleItem> => {
      const state = serviceState(unit);
      const self = name === SELF_UNIT;
      return {
        id: `${this.key}:${name}`,
        source: this.id,
        environment: this.environment,
        name: name.replace(/\.service$/, ""),
        description: displayText(unit.Description || name),
        scope: "user",
        state,
        enabled: unit.UnitFileState === "enabled",
        controllable: !self,
        canRun: false,
        schedule: unit.UnitFileState === "enabled" ? "컴퓨터를 켜면 자동으로 켜짐" : "자동으로 켜지지 않음",
        nextRun: null,
        lastRun: startedAt(unit),
        lastResult: state === "failed" ? "failure" : state === "running" ? "success" : "unknown",
        command: execLabel(unit.ExecStart),
        controlHint: self
          ? "이 화면을 내주는 서비스라 여기서 끄지 않습니다. 터미널에서 systemctl --user로 다뤄 주세요."
          : "켜 두는 서비스는 Muster에서 켜고 끌 수 있습니다.",
        metadata: {
          service: name,
          unitFileState: unit.UnitFileState || "unknown",
          fragmentPath: unit.FragmentPath || "",
        },
        service: await serviceInfo(unit, state),
      };
    }));
  }

  async collect(): Promise<AdapterSnapshot> {
    const label = this.user ? "사용자 systemd" : "시스템 systemd";
    try {
      const list = await runCommand(
        "systemctl",
        this.args("list-timers", "--all", "--no-pager", "--output=json"),
      );
      if (list.exitCode !== 0) throw new Error(commandError(list));

      const rows = JSON.parse(list.stdout) as TimerRow[];
      // list-timers는 메모리에 올라온 타이머만 보인다(systemctl(1): "List timer units currently in memory").
      // 꺼서(disable --now) 내려간 타이머는 빠지므로, 유닛 파일 목록에서 disabled인 타이머를 더해 다시 켤 수 있게 한다.
      const files = await runCommand(
        "systemctl",
        this.args("list-unit-files", "--type=timer", "--no-pager", "--output=json"),
      );
      if (files.exitCode === 0) {
        const listed = new Set(rows.map((row) => row.unit));
        try {
          for (const file of JSON.parse(files.stdout) as { unit_file: string; state: string }[]) {
            if (file.state === "disabled" && UNIT_PATTERN.test(file.unit_file) && !listed.has(file.unit_file)) {
              rows.push({ next: null, last: 0, unit: file.unit_file, activates: "" });
            }
          }
        } catch {
          // JSON 출력이 없는 옛 systemd에서는 꺼진 타이머를 보이지 않는다.
        }
      }
      const timerNames = rows.map((row) => row.unit).filter((name) => UNIT_PATTERN.test(name));

      const timerProperties = timerNames.length
        ? await runCommand(
            "systemctl",
            this.args(
              "show",
              ...timerNames,
              "--property=Id,Description,LoadState,ActiveState,UnitFileState,TimersCalendar,TimersMonotonic,FragmentPath,Unit",
              "--no-pager",
            ),
          )
        : { stdout: "", stderr: "", exitCode: 0 };
      const timers = parseBlocks(timerProperties.stdout);
      for (const row of rows) {
        if (!row.activates) row.activates = timers.get(row.unit)?.Unit ?? "";
      }
      const serviceNames = rows
        .map((row) => row.activates)
        .filter((name) => UNIT_PATTERN.test(name));
      const serviceProperties = serviceNames.length
        ? await runCommand(
            "systemctl",
            this.args(
              "show",
              ...serviceNames,
              "--property=Id,Result,ExecStart,ExecMainStartTimestamp",
              "--no-pager",
            ),
          )
        : { stdout: "", stderr: "", exitCode: 0 };

      const services = parseBlocks(serviceProperties.stdout);
      const timerItems: ScheduleItem[] = rows.map((row) => {
        const timer = timers.get(row.unit) ?? {};
        const service = services.get(row.activates) ?? {};
        const enabled = timer.UnitFileState === "enabled" || timer.UnitFileState === "static";
        const failed = service.Result === "failed" || timer.ActiveState === "failed";
        return {
          id: `${this.key}:${row.unit}`,
          source: this.id,
          environment: this.environment,
          name: row.unit.replace(/\.timer$/, ""),
          description: displayText(timer.Description || row.activates),
          scope: this.user ? "user" : "system",
          state: failed ? "failed" : enabled ? "idle" : "paused",
          enabled,
          controllable: this.user,
          canRun: this.user,
          schedule: calendarLabel(timer),
          nextRun: toIso(row.next),
          lastRun: toIso(row.last),
          // Result is "success" by default for a service that has not run since the manager started
          // (systemd.exec(5): ExecMainStartTimestamp stays empty until the main process starts). On 2026-12-16
          // a manager restart made a heartbeat that had failed since 12-04 read as a success, so an empty
          // start time means the result is not known.
          lastResult:
            service.Result === "failed"
              ? "failure"
              : service.Result === "success" && service.ExecMainStartTimestamp
                ? "success"
                : "unknown",
          command: execLabel(service.ExecStart),
          controlHint: this.user
            ? "사용자 범위 timer는 Muster에서 제어할 수 있습니다."
            : "시스템 범위 timer는 현재 조회 전용입니다.",
          metadata: {
            timer: row.unit,
            service: row.activates,
            unitFileState: timer.UnitFileState || "unknown",
            // 타이머 파일 위치. /etc/systemd와 ~/.config/systemd 아래면 사람이 설치한 타이머다(kyle-dev-portal이 패키지 타이머와 가르는 데 쓴다).
            fragmentPath: timer.FragmentPath || "",
          },
        };
      });

      const serviceItems = await this.collectServices(new Set(serviceNames));
      const schedules = [...timerItems, ...serviceItems];

      return {
        source: {
          id: this.id,
          environment: this.environment,
          name: label,
          shortName: this.user ? "User" : "System",
          status: schedules.length ? "connected" : "empty",
          count: schedules.length,
          controllable: this.user,
          message: schedules.length
            ? serviceItems.length
              ? `timer ${timerItems.length}개와 켜 두는 서비스 ${serviceItems.length}개를 찾았습니다.`
              : `${timerItems.length}개의 timer를 찾았습니다.`
            : this.user ? "등록된 timer와 켜 두는 서비스가 없습니다." : "등록된 timer가 없습니다.",
        },
        schedules,
      };
    } catch (error) {
      return {
        source: {
          id: this.id,
          environment: this.environment,
          name: label,
          shortName: this.user ? "User" : "System",
          status: "error",
          count: 0,
          controllable: this.user,
          message: readFailure(error, this.user),
        },
        schedules: [],
      };
    }
  }

  async action(id: string, action: ScheduleAction): Promise<string> {
    if (!this.user) throw new Error("시스템 timer는 조회 전용입니다.");
    const unit = id.slice(`${this.key}:`.length);
    if (!UNIT_PATTERN.test(unit)) throw new Error("올바르지 않은 systemd unit입니다.");
    if (unit.endsWith(".service")) return this.serviceAction(unit, action);

    let args: string[];
    if (action === "run") {
      const service = unit.replace(/\.timer$/, ".service");
      args = this.args("start", service);
    } else {
      args = this.args(action, "--now", unit);
    }
    const result = await runCommand("systemctl", args, { timeoutMs: 20_000 });
    if (result.exitCode !== 0) throw new Error(commandError(result));

    if (action === "run") return `${unit.replace(/\.timer$/, ".service")} 실행을 요청했습니다.`;
    return `${unit}를 ${action === "enable" ? "켰습니다" : "껐습니다"}.`;
  }

  // 목록에 나온 서비스만 켜고 끈다. 이름만 보고 허용하면 dbus처럼 세션이 기대는 서비스도 끌 수 있다.
  private async serviceAction(unit: string, action: ScheduleAction): Promise<string> {
    if (action === "run") throw new Error("켜 두는 서비스에는 지금 실행이 없습니다. 켜기를 사용해 주세요.");
    if (unit === SELF_UNIT) throw new Error(`${unit}는 이 화면을 내주는 서비스라 여기서 켜고 끄지 않습니다.`);
    const shown = await runCommand("systemctl", this.args("show", unit, SERVICE_PROPERTIES, "--no-pager"));
    const properties = parseBlocks(shown.stdout).get(unit);
    if (!properties || !isLongRunning(properties)) {
      throw new Error(`${unit}는 사람이 설치한 켜 두는 서비스가 아니라서 켜고 끄지 않습니다.`);
    }
    const result = await runCommand("systemctl", this.args(action, "--now", unit), { timeoutMs: 20_000 });
    if (result.exitCode !== 0) throw new Error(commandError(result));
    // 실패한 서비스는 꺼도 failed로 남아 목록에 계속 「실패」로 보인다. 남은 표시만 지우는 명령이라 결과는 보지 않는다.
    if (action === "disable") await runCommand("systemctl", this.args("reset-failed", unit));
    return `${unit}를 ${action === "enable" ? "켰습니다" : "껐습니다"}.`;
  }

  async logs(id: string): Promise<LogsResponse> {
    const unit = id.slice(`${this.key}:`.length).replace(/\.timer$/, ".service");
    if (!UNIT_PATTERN.test(unit)) throw new Error("올바르지 않은 systemd unit입니다.");
    const result = await runCommand(
      "journalctl",
      [...(this.user ? ["--user"] : []), "-u", unit, "-n", "80", "--no-pager", "--output=short-iso"],
    );
    if (result.exitCode !== 0) {
      return { available: false, lines: [], message: commandError(result) };
    }
    const lines = result.stdout.split("\n").filter(Boolean);
    return {
      available: lines.length > 0,
      lines,
      message: lines.length ? "최근 로그 80줄입니다." : "표시할 로그가 없습니다.",
    };
  }
}
