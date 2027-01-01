import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { portAnswers } from "../port-probe.js";
import { isLongRunning, localUrl, serviceState, startedAt } from "./user-services.js";

// 2027-01-01 노트북의 systemctl --user show 출력에서 옮긴 꼴이다.
const muster = {
  Id: "muster.service",
  TriggeredBy: "",
  LoadState: "loaded",
  ActiveState: "active",
  SubState: "running",
  FragmentPath: "/home/kyle/.config/systemd/user/muster.service",
  UnitFileState: "enabled",
  Type: "simple",
};

describe("isLongRunning", () => {
  it("사람이 설치한 켜 두는 서비스만 고른다", () => {
    expect(isLongRunning(muster)).toBe(true);
    expect(isLongRunning({ ...muster, FragmentPath: "/usr/lib/systemd/user/dbus.service" })).toBe(false);
    expect(isLongRunning({ ...muster, Type: "oneshot" })).toBe(false);
    expect(isLongRunning({ ...muster, TriggeredBy: "kyle-dev-portal-now.timer" })).toBe(false);
    expect(isLongRunning({ ...muster, LoadState: "not-found" })).toBe(false);
  });
});

describe("serviceState", () => {
  it("다시 시작을 기다리는 실패를 켜짐으로 보이지 않는다", () => {
    expect(serviceState(muster)).toBe("running");
    expect(serviceState({ ActiveState: "activating", SubState: "auto-restart" })).toBe("failed");
    expect(serviceState({ ActiveState: "failed", SubState: "failed" })).toBe("failed");
    expect(serviceState({ ActiveState: "inactive", SubState: "dead" })).toBe("paused");
  });
});

describe("localUrl", () => {
  it("설명에 적힌 이 컴퓨터의 주소만 읽는다", () => {
    expect(localUrl("muster local API (127.0.0.1:4318)")).toEqual({ url: "http://127.0.0.1:4318/", port: 4318 });
    expect(localUrl("journal (localhost:4820)")?.url).toBe("http://localhost:4820/");
    expect(localUrl("somewhere (192.168.0.2:80)")).toBeNull();
    expect(localUrl("too big 127.0.0.1:99999")).toBeNull();
  });
});

it("startedAt은 켠 적 없는 서비스를 비워 둔다", () => {
  expect(startedAt({ ExecMainStartTimestamp: "@1798449027" })).toBe("2026-12-28T09:10:27.000Z");
  expect(startedAt({ ExecMainStartTimestamp: "" })).toBeNull();
});

it("portAnswers는 열린 포트와 닫힌 포트를 가른다", async () => {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  expect(await portAnswers(port)).toBe(true);
  await new Promise((done) => server.close(done));
  expect(await portAnswers(port)).toBe(false);
});
