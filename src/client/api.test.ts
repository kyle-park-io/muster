import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOverview } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("request", () => {
  it("서버가 꺼져 연결하지 못하면 JSON 오류 대신 서버를 확인하라고 알린다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(fetchOverview()).rejects.toThrow("로컬 API에 연결하지 못했습니다.");
  });

  it("개발 서버의 프록시가 JSON이 아닌 응답을 주어도 같은 안내를 보인다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    await expect(fetchOverview()).rejects.toThrow("로컬 API에 연결하지 못했습니다.");
  });
});
