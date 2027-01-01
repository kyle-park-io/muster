import type { EnvironmentId, ScheduleItem, ScheduleState, SourceId } from "../shared/types";

const relativeFormatter = new Intl.RelativeTimeFormat("ko", { numeric: "auto" });
const fullFormatter = new Intl.DateTimeFormat("ko-KR", {
  month: "short",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const timeFormatter = new Intl.DateTimeFormat("ko-KR", {
  hour: "2-digit",
  minute: "2-digit",
});

export const sourceNames: Record<SourceId, string> = {
  "windows-task": "Windows Tasks",
  "systemd-user": "systemd User",
  "systemd-system": "systemd System",
  cron: "Cron",
  codex: "Codex",
  claude: "Claude",
};

export const environmentNames: Record<EnvironmentId, string> = {
  windows: "Windows",
  wsl: "WSL",
  macos: "macOS",
  linux: "Linux",
  unknown: "기타",
};

export const stateNames: Record<ScheduleState, string> = {
  running: "실행 중",
  idle: "대기 중",
  paused: "꺼짐",
  failed: "실패",
  unknown: "알 수 없음",
};

// 켜 두는 서비스의 상태. 켜져 있어도 주소의 포트가 연결을 받지 않으면 정상으로 보이지 않는다.
export function serviceStatus(item: ScheduleItem): { text: string; tone: ScheduleState } {
  if (item.state === "running" && item.service?.answering === false) return { text: "응답 없음", tone: "paused" };
  return { text: stateNames[item.state], tone: item.state };
}

// 누를 단추가 끄기인지. 서비스는 자동으로 켜지게 해 두었어도 systemctl stop으로 멈춰 있을 수 있어 지금 상태로 정한다.
export function isOn(item: ScheduleItem): boolean {
  return item.service ? item.state !== "paused" : item.enabled;
}

export function formatDate(value: string | null): string {
  return value ? fullFormatter.format(new Date(value)) : "예정 없음";
}

export function formatTime(value: string | null): string {
  return value ? timeFormatter.format(new Date(value)) : "미정";
}

export function relativeDate(value: string | null): string {
  if (!value) return "예정 없음";
  const difference = new Date(value).getTime() - Date.now();
  const minutes = Math.round(difference / 60_000);
  if (Math.abs(minutes) < 60) return relativeFormatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relativeFormatter.format(hours, "hour");
  return relativeFormatter.format(Math.round(hours / 24), "day");
}

export function isToday(value: string | null): boolean {
  if (!value) return false;
  const date = new Date(value);
  const today = new Date();
  return date.getFullYear() === today.getFullYear()
    && date.getMonth() === today.getMonth()
    && date.getDate() === today.getDate();
}

export function actionCommand(item: ScheduleItem, action: "enable" | "disable" | "run"): string {
  if (item.source === "windows-task") {
    const command = action === "run"
      ? "Start-ScheduledTask"
      : action === "enable"
        ? "Enable-ScheduledTask"
        : "Disable-ScheduledTask";
    return `${command} -TaskName "${item.metadata.taskName}" -TaskPath "${item.metadata.taskPath}"`;
  }
  if (item.service) return `systemctl --user ${action} --now ${item.metadata.service}`;
  if (item.source === "systemd-user") {
    if (action === "run") return `systemctl --user start ${item.metadata.service}`;
    return `systemctl --user ${action} --now ${item.metadata.timer}`;
  }
  if (item.source === "cron") {
    if (action === "run") return item.command;
    return action === "enable" ? "crontab 원본 행 복원" : "crontab 행 안전하게 일시정지";
  }
  return "조회 전용";
}
