import { runCommand } from "../processes/command.js";
import type { AgentExecutionOptions, AgentProvider, ProviderStatus } from "./agent.js";

export class ClaudeAgentProvider implements AgentProvider {
  readonly id = "claude";
  readonly name = "Claude";

  async checkAvailability(): Promise<ProviderStatus> {
    try {
      const version = await runCommand("claude", ["--version"], { cwd: process.cwd() });
      if (version.exitCode !== 0) return { available: false, detail: version.stderr.trim() || "Claude is unavailable" };
      const auth = await runCommand("claude", ["auth", "status"], { cwd: process.cwd() });
      return {
        available: auth.exitCode === 0,
        detail: auth.exitCode === 0 ? version.stdout.trim() : "Claude is installed but not authenticated",
      };
    } catch (error) {
      return { available: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  execute(options: AgentExecutionOptions) {
    return runCommand(
      "claude",
      ["--print", "--verbose", "--output-format", "stream-json", "--permission-mode", "acceptEdits"],
      {
        cwd: options.cwd,
        stdin: options.prompt,
        onStdout: options.onStdout,
        onStderr: options.onStderr,
      },
    );
  }
}
