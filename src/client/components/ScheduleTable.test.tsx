// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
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

  it("좁은 화면에서 줄을 카드로 쌓을 때 이름 칸을 뺀 칸마다 그 열의 이름이 붙는다", () => {
    render(<ScheduleTable {...props} schedules={[item, { ...item, id: "systemd-user:wsl:backup", source: "systemd-user", name: "backup.timer" }]} />);
    const table = screen.getByRole("table", { name: "스케줄 목록" });
    const headers = within(table).getAllByRole("columnheader").map((header) => header.textContent);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const cells = within(row).getAllByRole("cell");
      expect(cells).toHaveLength(headers.length);
      // 첫 칸(이름)은 카드 제목, 마지막 칸은 「상세 보기」 버튼이라 열 이름을 붙이지 않는다.
      const labels = cells.map((cell) => cell.querySelector(".cell-label")?.textContent ?? null);
      expect(labels).toEqual([null, ...headers.slice(1, -1), null]);
    }
  });

  it("CSS로 줄을 카드로 바꿔도 화면 읽기 프로그램이 표로 읽도록 표의 역할을 적어 둔다", () => {
    const { container } = render(<ScheduleTable {...props} schedules={[item]} />);
    expect(container.querySelector("table")?.getAttribute("role")).toBe("table");
    expect([...container.querySelectorAll("thead, tbody")].map((group) => group.getAttribute("role"))).toEqual(["rowgroup", "rowgroup"]);
    expect([...container.querySelectorAll("tr")].every((row) => row.getAttribute("role") === "row")).toBe(true);
    expect([...container.querySelectorAll("th")].every((header) => header.getAttribute("role") === "columnheader")).toBe(true);
    expect([...container.querySelectorAll("td")].every((cell) => cell.getAttribute("role") === "cell")).toBe(true);
  });

  it("표가 목록 칸보다 넓어지는 폭부터 카드로 쌓는다", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
    const tableWidth = Number(/\.schedule-table\s*\{[^}]*min-width:\s*(\d+)px/.exec(css)?.[1]);
    const cardQuery = /@container schedules \(max-width:\s*(\d+)px\)\s*\{([\s\S]*?)\n\}/.exec(css);
    expect(tableWidth).toBeGreaterThan(0);
    expect(Number(cardQuery?.[1])).toBe(tableWidth - 1);
    expect(cardQuery?.[2]).toMatch(/\.schedule-table tr\s*\{[^}]*display:\s*grid/);
    expect(cardQuery?.[2]).toMatch(/\.schedule-table\s*\{[^}]*min-width:\s*0/);
  });
});
