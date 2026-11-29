// 묻고 알리는 창은 브라우저 기본 창(confirm, alert, prompt)으로 띄우지 않고 ConfirmDialog 같은 화면의 창으로 만든다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("화면 코드", () => {
  it("브라우저 기본 창을 쓰지 않는다", () => {
    const found = files(join(import.meta.dirname, ".")).filter((file) =>
      /(^|[^.\w])(window\.)?(confirm|alert|prompt)\(/m.test(readFileSync(file, "utf8")));
    expect(found).toEqual([]);
  });
});
