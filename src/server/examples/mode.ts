// 예제 모드를 켠다. index.ts가 MUSTER_EXAMPLES를 받았을 때만 부른다.
import { resolve, join } from "node:path";
import type { PlatformInfo } from "../../shared/types.js";
import { createAdapters } from "../adapters/index.js";
import type { SchedulerAdapter } from "../adapters/types.js";
import { setCommandRunner } from "../command.js";
import { setPortProbe } from "../port-probe.js";
import { createExampleProbe, createExampleRunner } from "./runner.js";
import { LOCAL_HOME, readStore } from "./store.js";

// 소스가 가장 많이 보이는 WSL로 둔다(Windows 작업, systemd, cron, 두 환경의 에이전트).
export const EXAMPLE_PLATFORM: PlatformInfo = {
  id: "wsl",
  label: "WSL",
  release: "6.6.0-example-microsoft-standard-WSL2",
  architecture: "x64",
};
export const EXAMPLE_HOSTNAME = "example-host";
// 이 노트북에서 진짜 muster가 상시 실행되는 포트다(deploy/install-user-service.sh). 예제 모드는 이 포트를 쓰지 않는다.
const REAL_PORT = 4318;

export interface ExampleMode {
  adapters: SchedulerAdapter[];
  platform: PlatformInfo;
  hostname: string;
}

export function startExampleMode(dir: string, port: number): ExampleMode {
  if (port === REAL_PORT) {
    throw new Error(`예제 모드는 진짜 muster의 포트 ${REAL_PORT}를 쓰지 않습니다. MUSTER_PORT를 다른 값으로 주세요(script/server는 4331).`);
  }
  const root = resolve(dir);
  readStore(root);
  setCommandRunner(createExampleRunner(root));
  setPortProbe(createExampleProbe(root));
  return {
    adapters: createAdapters(EXAMPLE_PLATFORM, join(root, LOCAL_HOME)),
    platform: EXAMPLE_PLATFORM,
    hostname: EXAMPLE_HOSTNAME,
  };
}
