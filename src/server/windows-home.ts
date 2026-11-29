import { homedir } from "node:os";
import type { PlatformId } from "../shared/types.js";
import { runCommand } from "./command.js";

async function findWindowsHome(platform: PlatformId): Promise<string | null> {
  if (platform === "windows") return homedir();
  if (platform !== "wsl") return null;

  const homeResult = await runCommand(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; [Environment]::GetFolderPath('UserProfile')",
    ],
  );
  const windowsPath = homeResult.stdout.trim().replace(/^\uFEFF/, "").replaceAll("\r", "");
  if (homeResult.exitCode !== 0 || !windowsPath) return null;

  const wslPathResult = await runCommand("wslpath", ["-u", windowsPath]);
  if (wslPathResult.exitCode !== 0) return null;
  return wslPathResult.stdout.trim() || null;
}

// Windows 사용자 폴더는 어댑터 목록마다 한 번만 찾는다. 목록을 새로 만들면(예제 시험이 저장소를 바꿀 때) 다시 찾는다.
export function windowsHomeFinder(platform: PlatformId): () => Promise<string | null> {
  let cached: Promise<string | null> | null = null;
  return () => {
    cached ??= findWindowsHome(platform).catch(() => null);
    return cached;
  };
}
