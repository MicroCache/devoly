import type { AgentId, AgentModel, AgentPhase, ReasoningEffort } from "@devoly/shared";
import type { CommandResult } from "../processes/command.js";

export interface ProviderStatus {
  available: boolean;
  detail: string;
}

export interface AgentExecutionOptions {
  cwd: string;
  phase: AgentPhase;
  prompt: string;
  model: string | null;
  reasoningEffort: ReasoningEffort | null;
  readOnly: boolean;
  onStdout: (chunk: string) => void;
  onStderr: (chunk: string) => void;
}

export interface AgentProvider {
  readonly id: AgentId;
  readonly name: string;
  checkAvailability(): Promise<ProviderStatus>;
  listModels(): Promise<AgentModel[]>;
  execute(options: AgentExecutionOptions): Promise<CommandResult>;
}
