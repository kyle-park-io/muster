import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAdapters } from "./adapters/index.js";
import { buildApp } from "./app.js";
import { startExampleMode } from "./examples/mode.js";
import { detectPlatform } from "./platform.js";

const port = Number(process.env.MUSTER_PORT ?? 4318);
const host = "127.0.0.1";
const currentDirectory = dirname(fileURLToPath(import.meta.url));
const clientRoot = process.env.NODE_ENV === "production"
  ? join(currentDirectory, "..", "..", "dist", "client")
  : undefined;

// MUSTER_EXAMPLES에 예제 저장소 폴더(script/setup이 만든 .work/examples)를 주면 예제 모드로 실행한다.
// 이 변수는 script/server만 넣는다. 없으면 늘 진짜 명령을 읽는다.
const examples = process.env.MUSTER_EXAMPLES;
const setup = examples
  ? startExampleMode(examples, port)
  : (() => {
      const platform = detectPlatform();
      return { adapters: createAdapters(platform), platform, hostname: hostname() };
    })();

const app = await buildApp({ ...setup, port, clientRoot });
await app.listen({ host, port });
