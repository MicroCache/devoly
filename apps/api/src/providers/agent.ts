import type { AgentPhase } from "@devoly/shared";
import type { CommandResult } from "../processes/command.js";

export interface ProviderStatus {
  available: boolean;
  detail: string;
}

export interface AgentExecutionOptions {
  cwd: string;
  phase: AgentPhase;
  prompt: string;
  onStdout: (chunk: string) => void;
  onStderr: (chunk: string) => void;
}

export interface AgentProvider {
  readonly id: string;
  readonly name: string;
  checkAvailability(): Promise<ProviderStatus>;
  execute(options: AgentExecutionOptions): Promise<CommandResult>;
}
