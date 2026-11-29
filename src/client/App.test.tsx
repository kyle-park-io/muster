// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewResponse } from "../shared/types";
import App from "./App";

const overview: OverviewResponse = {
  generatedAt: "2026-11-29T06:00:00.000Z",
  hostname: "example-host",
  timezone: "Asia/Seoul",
  platform: { id: "linux", label: "Linux", release: "", architecture: "x64" },
  platforms: [{ id: "linux", label: "Linux", release: "", architecture: "x64" }],
  sources: [],
  schedules: [],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("새로고침이 실패하면 앞서 받은 목록이 언제 것인지와 다시 시도 버튼을 보인다", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(overview)))
      .mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch);
    render(<App />);
    await screen.findByText("등록된 스케줄이 없습니다");

    fireEvent.click(screen.getByRole("button", { name: "새로고침" }));
    const banner = await screen.findByRole("alert");
    expect(banner.textContent).toContain("에 받은 목록을 보이고 있습니다.");
    expect(banner.textContent).toContain("로컬 API에 연결하지 못했습니다.");
    expect(screen.getByText("연결 끊김")).toBeTruthy();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeTruthy();
  });

  it("처음부터 API에 닿지 못하면 이유와 다시 시도 버튼을 보인다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    render(<App />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("로컬 API에 연결할 수 없습니다");
    expect(alert.textContent).toContain("Muster 서버(pnpm dev, pnpm start, muster.service)가 실행 중인지");
    expect(alert.textContent).not.toContain("Failed to fetch");
  });
});
