export type SourceId =
  | "windows-task"
  | "systemd-user"
  | "systemd-system"
  | "cron"
  | "codex"
  | "claude";

export type ScheduleState = "running" | "idle" | "paused" | "failed" | "unknown";

export type SourceStatus = "connected" | "empty" | "unavailable" | "error";

export type PlatformId = "windows" | "wsl" | "macos" | "linux" | "unknown";

export type EnvironmentId = PlatformId;

export interface PlatformInfo {
  id: PlatformId;
  label: string;
  release: string;
  architecture: string;
}

export interface SchedulerSource {
  id: SourceId;
  environment: EnvironmentId;
  name: string;
  shortName: string;
  status: SourceStatus;
  count: number;
  controllable: boolean;
  message: string;
}

// 계속 켜 두는 사용자 systemd 서비스에만 있는 값. 정해진 시각에 실행되는 작업에는 없다.
export interface ServiceInfo {
  // 유닛의 Description에 적힌 이 컴퓨터의 주소(127.0.0.1:4318, localhost:4820). 없으면 null.
  url: string | null;
  // 그 주소의 포트가 연결을 받는지. 주소가 없거나 켜져 있지 않아 확인하지 않았으면 null.
  answering: boolean | null;
}

export interface ScheduleItem {
  id: string;
  source: SourceId;
  environment: EnvironmentId;
  name: string;
  description: string;
  scope: "user" | "system" | "windows" | "agent";
  state: ScheduleState;
  enabled: boolean;
  controllable: boolean;
  canRun: boolean;
  schedule: string;
  nextRun: string | null;
  lastRun: string | null;
  lastResult: "success" | "failure" | "unknown";
  command: string;
  controlHint: string;
  metadata: Record<string, string>;
  service?: ServiceInfo;
}

export interface OverviewResponse {
  generatedAt: string;
  hostname: string;
  timezone: string;
  platform: PlatformInfo;
  platforms: PlatformInfo[];
  sources: SchedulerSource[];
  schedules: ScheduleItem[];
}

export type ScheduleAction = "enable" | "disable" | "run";

export interface ActionResponse {
  ok: boolean;
  message: string;
}

export interface LogsResponse {
  lines: string[];
  available: boolean;
  message: string;
}
