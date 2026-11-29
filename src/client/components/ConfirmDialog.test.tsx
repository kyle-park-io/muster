// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScheduleItem } from "../../shared/types";
import { ConfirmDialog } from "./ConfirmDialog";

const item: ScheduleItem = {
  id: "systemd-user:wsl:example-report.timer",
  source: "systemd-user",
  environment: "wsl",
  name: "example-report",
  description: "",
  scope: "user",
  state: "failed",
  enabled: true,
  controllable: true,
  canRun: true,
  schedule: "daily",
  nextRun: null,
  lastRun: null,
  lastResult: "failure",
  command: "",
  controlHint: "",
  metadata: { timer: "example-report.timer", service: "example-report.service" },
};

afterEach(cleanup);

const props = { item, action: "run" as const, onCancel: vi.fn(), onConfirm: vi.fn() };

describe("ConfirmDialog", () => {
  it("누른 뒤에는 무엇을 하는 중인지와 걸릴 시간을 창 안에 보인다", () => {
    render(<ConfirmDialog {...props} busy result={null} />);
    expect(screen.getByText("실행을 요청하는 중입니다. 명령이 끝날 때까지 최대 20초 걸립니다.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "실행을 요청하는 중..." })).toHaveProperty("disabled", true);
  });

  it("실패하면 창을 닫지 않고 이유를 빨간 상자에 쓰고 다시 누를 버튼을 둔다", () => {
    render(<ConfirmDialog {...props} busy={false} result={{ ok: false, message: "Job for example-report.service failed." }} />);
    expect(screen.getByRole("alert").textContent).toContain("실행하지 못했습니다");
    expect(screen.getByRole("alert").textContent).toContain("Job for example-report.service failed.");
    expect(screen.getByRole("button", { name: "다시 실행" })).toBeTruthy();
    expect(screen.getByText("닫기", { selector: ".cancel-button" })).toBeTruthy();
  });

  it("끝나면 결과를 창 안에 쓰고 닫기만 남긴다", () => {
    render(<ConfirmDialog {...props} busy={false} result={{ ok: true, message: "example-report.service 실행을 요청했습니다." }} />);
    expect(screen.getByRole("status").textContent).toContain("example-report.service 실행을 요청했습니다.");
    expect(screen.queryByRole("button", { name: "다시 실행" })).toBeNull();
    expect(screen.queryByRole("button", { name: "실행" })).toBeNull();
  });
});
