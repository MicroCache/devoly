import type { AgentModel, ReasoningEffort } from "@devoly/shared";
import { runCommand } from "../processes/command.js";
import type { AgentExecutionOptions, AgentProvider, ProviderStatus } from "./agent.js";

const knownClaudeEfforts = new Set<ReasoningEffort>(["low", "medium", "high", "xhigh", "max", "ultracode"]);

export function parseClaudeEfforts(help: string): ReasoningEffort[] {
  const values = help.match(/--effort[^\n]*\(([^)]+)\)/)?.[1]?.split(",").map((value) => value.trim()) ?? [];
  const efforts = values.filter((value): value is ReasoningEffort => knownClaudeEfforts.has(value as ReasoningEffort));
  return efforts.length > 0 ? efforts : ["low", "medium", "high", "max"];
}

export function buildClaudeArguments(options: Pick<AgentExecutionOptions, "model" | "reasoningEffort" | "readOnly">): string[] {
  return [
    "--print", "--verbose", "--output-format", "stream-json", "--permission-mode", options.readOnly ? "plan" : "acceptEdits",
    ...(options.model ? ["--model", options.model] : []),
    ...(options.reasoningEffort ? ["--effort", options.reasoningEffort] : []),
  ];
}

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

  async listModels(): Promise<AgentModel[]> {
    const help = await runCommand("claude", ["--help"], { cwd: process.cwd() });
    if (help.exitCode !== 0) throw new Error(help.stderr.trim() || "Claude model discovery failed");
    const efforts = parseClaudeEfforts(help.stdout);
    return [
      { id: "sonnet", name: "Sonnet", defaultEffort: efforts.includes("high") ? "high" : null, supportedEfforts: efforts, isDefault: true },
      { id: "opus", name: "Opus", defaultEffort: efforts.includes("high") ? "high" : null, supportedEfforts: efforts, isDefault: false },
      { id: "haiku", name: "Haiku", defaultEffort: null, supportedEfforts: efforts, isDefault: false },
    ];
  }

  execute(options: AgentExecutionOptions) {
    return runCommand(
      "claude",
      buildClaudeArguments(options),
      {
        cwd: options.cwd,
        stdin: options.prompt,
        onStdout: options.onStdout,
        onStderr: options.onStderr,
      },
    );
  }
}
