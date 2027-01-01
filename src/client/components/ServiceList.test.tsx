// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScheduleItem } from "../../shared/types";
import { ServiceList } from "./ServiceList";

const service: ScheduleItem = {
  id: "systemd-user:wsl:example-calendar.service",
  source: "systemd-user",
  environment: "wsl",
  name: "example-calendar",
  description: "Example calendar (127.0.0.1:24801)",
  scope: "user",
  state: "running",
  enabled: true,
  controllable: true,
  canRun: false,
  schedule: "컴퓨터를 켜면 자동으로 켜짐",
  nextRun: null,
  lastRun: null,
  lastResult: "success",
  command: "",
  controlHint: "",
  metadata: { service: "example-calendar.service" },
  service: { url: "http://127.0.0.1:24801/", answering: true },
};

afterEach(cleanup);

describe("ServiceList", () => {
  it("켜진 서비스는 주소를 링크로 열고, 끄기를 누르면 끄는 동작을 알린다", () => {
    const onAction = vi.fn();
    render(<ServiceList services={[service]} onSelect={vi.fn()} onAction={onAction} />);
    expect(screen.getByText("실행 중")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("http://127.0.0.1:24801/");
    fireEvent.click(screen.getByRole("button", { name: "example-calendar 끄기" }));
    expect(onAction).toHaveBeenCalledWith(service, "disable");
  });

  it("켜져 있어도 주소가 응답하지 않으면 「응답 없음」으로 보인다", () => {
    render(<ServiceList services={[{ ...service, service: { url: "http://127.0.0.1:24801/", answering: false } }]} onSelect={vi.fn()} onAction={vi.fn()} />);
    expect(screen.getByText("응답 없음")).toBeTruthy();
    expect(screen.queryByText("실행 중")).toBeNull();
  });

  it("자동으로 켜지게 해 둔 서비스를 systemctl stop으로 멈췄으면 켜기를 보인다", () => {
    const onAction = vi.fn();
    const stopped: ScheduleItem = { ...service, state: "paused" };
    render(<ServiceList services={[stopped]} onSelect={vi.fn()} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: "example-calendar 켜기" }));
    expect(onAction).toHaveBeenCalledWith(stopped, "enable");
  });

  it("꺼진 서비스는 링크 대신 주소만 보이고, 켤 수 없는 서비스에는 버튼이 없다", () => {
    render(<ServiceList services={[{ ...service, state: "paused", enabled: false, controllable: false }]} onSelect={vi.fn()} onAction={vi.fn()} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: /켜기|끄기/ })).toBeNull();
  });
});
