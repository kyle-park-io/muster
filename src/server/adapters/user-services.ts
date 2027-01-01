// 사람이 설치한, 계속 켜 두는 사용자 systemd 서비스(달력, 영상 게시 관리 같은 로컬 화면)를 읽는다.
// 타이머가 부르는 서비스, 한 번 실행하고 끝나는 서비스(oneshot), 패키지가 넣은 서비스는 넣지 않는다.
import type { ServiceInfo, ScheduleState } from "../../shared/types.js";
import { portAnswers } from "../port-probe.js";

export type UnitProperties = Record<string, string>;

export const SERVICE_PROPERTIES =
  "--property=Id,Description,LoadState,ActiveState,SubState,UnitFileState,FragmentPath,Type,TriggeredBy,ExecStart,ExecMainStartTimestamp";

// 이 API를 내주는 서비스. Muster에서 끄면 다시 켤 길도 함께 사라지므로 켜고 끄지 않는다.
export const SELF_UNIT = "muster.service";

// 사람이 설치한 유닛은 ~/.config/systemd/user에 있다. kyle-dev-portal의 installed_by_person과 같은 기준이다.
export function isLongRunning(unit: UnitProperties): boolean {
  return unit.LoadState === "loaded"
    && Boolean(unit.FragmentPath?.includes("/.config/systemd/"))
    && unit.Type !== "oneshot"
    && !/\.timer\b/.test(unit.TriggeredBy ?? "");
}

export function serviceState(unit: UnitProperties): ScheduleState {
  // Restart=on-failure는 실패한 뒤 activating(auto-restart)으로 기다린다. 되풀이해 실패하는 서비스가 켜진 것으로 보이지 않게 한다.
  if (unit.ActiveState === "failed" || unit.SubState === "auto-restart") return "failed";
  if (unit.ActiveState === "active" || unit.ActiveState === "activating" || unit.ActiveState === "reloading") return "running";
  return "paused";
}

export function localUrl(description: string): { url: string; port: number } | null {
  const match = description.match(/\b(127\.0\.0\.1|localhost):(\d{2,5})\b/);
  const port = Number(match?.[2]);
  return match && port <= 65535 ? { url: `http://${match[1]}:${port}/`, port } : null;
}

// --timestamp=unix는 「@1798449027」로 찍는다. 한 번도 켜지 않았으면 비어 있다.
export function startedAt(unit: UnitProperties): string | null {
  const seconds = unit.ExecMainStartTimestamp?.match(/^@(\d+)$/)?.[1];
  return seconds && seconds !== "0" ? new Date(Number(seconds) * 1000).toISOString() : null;
}

export async function serviceInfo(unit: UnitProperties, state: ScheduleState): Promise<ServiceInfo> {
  const address = localUrl(unit.Description ?? "");
  return {
    url: address?.url ?? null,
    answering: address && state === "running" ? await portAnswers(address.port) : null,
  };
}
