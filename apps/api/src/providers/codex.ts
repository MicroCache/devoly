import { runCommand } from "../processes/command.js";
import type { AgentExecutionOptions, AgentProvider, ProviderStatus } from "./agent.js";

export class CodexAgentProvider implements AgentProvider {
  readonly id = "codex";
  readonly name = "Codex";

  async checkAvailability(): Promise<ProviderStatus> {
    try {
      const version = await runCommand("codex", ["--version"], { cwd: process.cwd() });
      if (version.exitCode !== 0) return { available: false, detail: version.stderr.trim() || "Codex is unavailable" };
      const auth = await runCommand("codex", ["login", "status"], { cwd: process.cwd() });
      return {
        available: auth.exitCode === 0,
        detail: auth.exitCode === 0 ? version.stdout.trim() : auth.stderr.trim() || auth.stdout.trim() || "Codex is not authenticated",
      };
    } catch (error) {
      return { available: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  execute(options: AgentExecutionOptions) {
    return runCommand(
      "codex",
      ["exec", "--json", "--color", "never", "--sandbox", "workspace-write", "--skip-git-repo-check", "--cd", options.cwd, "-"],
      {
        cwd: options.cwd,
        stdin: options.prompt,
        onStdout: options.onStdout,
        onStderr: options.onStderr,
      },
    );
  }
}
