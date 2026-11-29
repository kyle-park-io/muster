// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScheduleItem } from "../../shared/types";
import { ScheduleTable } from "./ScheduleTable";

const item: ScheduleItem = {
  id: "cron:wsl:0123456789abcdef",
  source: "cron",
  environment: "wsl",
  name: "cron 작업 1",
  description: "/home/example/bin/example.sh",
  scope: "user",
  state: "idle",
  enabled: true,
  controllable: true,
  canRun: true,
  schedule: "*/30 * * * *",
  nextRun: null,
  lastRun: null,
  lastResult: "unknown",
  command: "/home/example/bin/example.sh",
  controlHint: "",
  metadata: {},
};

const props = { search: "", status: "all" as const, source: "all" as const, environment: "all" as const, onSearch: vi.fn(), onStatus: vi.fn(), onSelect: vi.fn() };

afterEach(cleanup);

describe("ScheduleTable", () => {
  it("등록된 작업이 하나도 없으면 필터를 바꾸라고 하지 않고 등록하는 곳을 알린다", () => {
    render(<ScheduleTable {...props} schedules={[]} />);
    expect(screen.getByText("등록된 스케줄이 없습니다")).toBeTruthy();
    expect(screen.queryByText("검색어나 필터를 바꿔 보세요.")).toBeNull();
  });

  it("작업은 있는데 조건에 맞는 것이 없으면 필터를 바꾸라고 한다", () => {
    render(<ScheduleTable {...props} schedules={[item]} search="없는 이름" />);
    expect(screen.getByText("조건에 맞는 스케줄이 없습니다")).toBeTruthy();
  });

  it("다음 실행이 없으면 「예정 없음」을 한 번만 쓴다", () => {
    render(<ScheduleTable {...props} schedules={[item]} />);
    expect(screen.getAllByText("예정 없음")).toHaveLength(1);
  });
});
