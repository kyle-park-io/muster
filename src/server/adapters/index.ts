import { homedir } from "node:os";
import { join } from "node:path";
import type { PlatformInfo } from "../../shared/types.js";
import { AgentAdapter } from "./agents.js";
import { CronAdapter } from "./cron.js";
import { SystemdAdapter } from "./systemd.js";
import type { SchedulerAdapter } from "./types.js";
import { WindowsTaskAdapter } from "./windows.js";
import { windowsHomeFinder } from "../windows-home.js";

// 플랫폼에 맞는 어댑터 목록을 만든다. 예제 모드는 같은 함수에 예제 플랫폼(WSL)과 예제 홈 폴더를 넘겨,
// 진짜 실행과 같은 어댑터가 같은 순서로 실행되게 한다.
export function createAdapters(
  platform: PlatformInfo,
  localHome: string = homedir(),
): SchedulerAdapter[] {
  const supportsWindows = platform.id === "windows" || platform.id === "wsl";
  const supportsSystemd = platform.id === "linux" || platform.id === "wsl";
  const supportsCron = platform.id !== "windows";
  const windowsHome = windowsHomeFinder(platform.id);

  return [
    ...(supportsWindows ? [new WindowsTaskAdapter()] : []),
    ...(supportsSystemd ? [
      new SystemdAdapter("user", platform.id),
      new SystemdAdapter("system", platform.id),
    ] : []),
    ...(supportsCron ? [new CronAdapter(platform.id)] : []),
    ...(supportsWindows ? [
      new AgentAdapter("claude", "windows", async () => {
        const home = await windowsHome();
        return home ? join(home, ".claude") : null;
      }),
      new AgentAdapter("codex", "windows", async () => {
        const home = await windowsHome();
        return home ? join(home, ".codex") : null;
      }),
    ] : []),
    ...(platform.id !== "windows" ? [
      new AgentAdapter("claude", platform.id, join(localHome, ".claude")),
      new AgentAdapter("codex", platform.id, join(localHome, ".codex")),
    ] : []),
  ];
}

export function findAdapter(adapters: SchedulerAdapter[], id: string): SchedulerAdapter | undefined {
  return adapters.find((adapter) => id.startsWith(`${adapter.key}:`));
}
