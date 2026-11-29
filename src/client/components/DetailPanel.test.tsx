// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScheduleItem } from "../../shared/types";
import { DetailPanel } from "./DetailPanel";

const item: ScheduleItem = {
  id: "systemd-user:wsl:example-archive.timer",
  source: "systemd-user",
  environment: "wsl",
  name: "example-archive",
  description: "",
  scope: "user",
  state: "paused",
  enabled: false,
  controllable: true,
  canRun: true,
  schedule: "*-*-01 05:00:00",
  nextRun: null,
  lastRun: null,
  lastResult: "unknown",
  command: "",
  controlHint: "",
  metadata: {},
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("DetailPanel", () => {
  it("한 번도 실행하지 않은 작업의 최근 실행을 「예정 없음」이 아니라 기록 없음으로 쓴다", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ available: false, lines: [], message: "표시할 로그가 없습니다." }))));
    render(<DetailPanel item={item} onClose={vi.fn()} onAction={vi.fn()} />);
    expect(screen.getByText("최근 실행").closest("div")?.textContent).toContain("실행 기록 없음");
    expect(screen.getByText("다음 실행").closest("div")?.textContent).toContain("예정 없음");
  });
});
