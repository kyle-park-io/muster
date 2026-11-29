import { spawn } from "node:child_process";

const MAX_OUTPUT_BYTES = 1024 * 1024;

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface CommandOptions {
  input?: string;
  timeoutMs?: number;
}

export type CommandRunner = (
  command: string,
  args: string[],
  options: CommandOptions,
) => Promise<CommandResult>;

// 어댑터가 밖의 명령(systemctl, crontab, powershell.exe)을 부르는 길은 이 함수 하나다.
// 예제 모드(MUSTER_EXAMPLES)는 setCommandRunner로 이 길을 가짜 실행기로 바꿔, 진짜 명령을 하나도 실행하지 않는다.
let runner: CommandRunner = spawnCommand;

export function setCommandRunner(next: CommandRunner): void {
  runner = next;
}

export function runCommand(
  command: string,
  args: string[],
  options: CommandOptions = {},
): Promise<CommandResult> {
  return runner(command, args, options);
}

function spawnCommand(
  command: string,
  args: string[],
  options: CommandOptions,
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`${command} 명령이 제한 시간을 초과했습니다.`));
    }, options.timeoutMs ?? 10_000);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (stdout.length < MAX_OUTPUT_BYTES) stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      if (stderr.length < MAX_OUTPUT_BYTES) stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      if (!settled) {
        settled = true;
        resolve({ stdout, stderr, exitCode: code ?? 1 });
      }
    });

    if (options.input !== undefined) child.stdin.end(options.input);
    else child.stdin.end();
  });
}

// 명령 자체가 없을 때(spawn의 ENOENT). 어댑터는 이때 무엇을 깔면 읽는지 알린다.
export function isMissingCommand(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (error as NodeJS.ErrnoException).code === "ENOENT" || /\bENOENT\b/.test(error.message);
}

export function isTimedOut(error: unknown): boolean {
  return error instanceof Error && error.message.includes("제한 시간을 초과했습니다");
}

export function commandError(result: CommandResult): string {
  return result.stderr.trim() || result.stdout.trim() || "명령 실행에 실패했습니다.";
}
