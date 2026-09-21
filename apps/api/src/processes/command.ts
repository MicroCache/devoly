import { spawn } from "node:child_process";

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface RunCommandOptions {
  cwd: string;
  stdin?: string;
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
}

export function runCommand(command: string, args: readonly string[], options: RunCommandOptions): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    for (const key of ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"]) {
      delete env[key];
    }
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      shell: false,
      env,
      stdio: [options.stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout!.on("data", (value: Buffer) => {
      const chunk = value.toString();
      stdout += chunk;
      options.onStdout?.(chunk);
    });
    child.stderr!.on("data", (value: Buffer) => {
      const chunk = value.toString();
      stderr += chunk;
      options.onStderr?.(chunk);
    });
    child.once("error", reject);
    child.once("close", (code) => resolve({ exitCode: code ?? 1, stdout, stderr }));
    if (options.stdin !== undefined) {
      child.stdin!.end(options.stdin);
    }
  });
}

export async function requireSuccess(command: string, args: readonly string[], options: RunCommandOptions): Promise<CommandResult> {
  const result = await runCommand(command, args, options);
  if (result.exitCode !== 0) {
    const detail = result.stderr.trim() || result.stdout.trim() || `exit code ${result.exitCode}`;
    throw new Error(`${command} failed: ${detail}`);
  }
  return result;
}
