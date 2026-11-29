import type {
  ActionResponse,
  LogsResponse,
  OverviewResponse,
  ScheduleAction,
} from "../shared/types";

const UNREACHABLE = "로컬 API에 연결하지 못했습니다. Muster 서버(pnpm dev, pnpm start, muster.service)가 실행 중인지 확인한 뒤 다시 시도를 눌러 주세요.";

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error(UNREACHABLE);
  }
  // 서버가 꺼져 개발 서버의 프록시가 빈 응답이나 HTML을 돌려주면 JSON을 읽지 못한다. 그 오류 문구 대신 연결 실패로 알린다.
  const data = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!data) throw new Error(UNREACHABLE);
  if (!response.ok) throw new Error(data.message || "요청을 처리하지 못했습니다. 다시 시도해 주세요.");
  return data;
}

export function fetchOverview(): Promise<OverviewResponse> {
  return request("/api/overview");
}

export function fetchLogs(id: string): Promise<LogsResponse> {
  return request(`/api/schedules/${encodeURIComponent(id)}/logs`);
}

export function runAction(id: string, action: ScheduleAction): Promise<ActionResponse> {
  return request(`/api/schedules/${encodeURIComponent(id)}/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
}
