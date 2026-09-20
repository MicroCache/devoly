import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { AgentModel, ReasoningEffort } from "@devoly/shared";
import { runCommand } from "../processes/command.js";
import type { AgentExecutionOptions, AgentProvider, ProviderStatus } from "./agent.js";

const reasoningEfforts = new Set<ReasoningEffort>(["low", "medium", "high", "xhigh", "max", "ultra"]);

interface CodexModelResponse {
  result?: {
    data?: Array<{
      id?: string;
      model?: string;
      displayName?: string;
      defaultReasoningEffort?: string;
      supportedReasoningEfforts?: Array<{ reasoningEffort?: string }>;
      hidden?: boolean;
      isDefault?: boolean;
    }>;
  };
  error?: { message?: string };
}

export function buildCodexArguments(options: Pick<AgentExecutionOptions, "cwd" | "model" | "reasoningEffort" | "readOnly">): string[] {
  const selection = [
    ...(options.model ? ["--model", options.model] : []),
    ...(options.reasoningEffort ? ["--config", `model_reasoning_effort=${JSON.stringify(options.reasoningEffort)}`] : []),
  ];
  return ["exec", ...selection, "--json", "--color", "never", "--sandbox", options.readOnly ? "read-only" : "workspace-write", "--skip-git-repo-check", "--cd", options.cwd, "-"];
}

export function parseCodexModels(response: CodexModelResponse): AgentModel[] {
  if (response.error) throw new Error(response.error.message || "Codex model discovery failed");
  return (response.result?.data ?? [])
    .filter((model) => !model.hidden && Boolean(model.id ?? model.model))
    .map((model) => {
      const efforts = (model.supportedReasoningEfforts ?? [])
        .map((item) => item.reasoningEffort)
        .filter((effort): effort is ReasoningEffort => reasoningEfforts.has(effort as ReasoningEffort));
      const defaultEffort = reasoningEfforts.has(model.defaultReasoningEffort as ReasoningEffort)
        ? model.defaultReasoningEffort as ReasoningEffort
        : null;
      return {
        id: model.id ?? model.model!,
        name: model.displayName ?? model.id ?? model.model!,
        defaultEffort,
        supportedEfforts: efforts,
        isDefault: Boolean(model.isDefault),
      };
    });
}

function discoverCodexModels(): Promise<AgentModel[]> {
  return new Promise((resolve, reject) => {
    const child = spawn("codex", ["app-server"], { cwd: process.cwd(), shell: false, env: process.env, stdio: ["pipe", "pipe", "pipe"] });
    const output = createInterface({ input: child.stdout });
    let stderr = "";
    let settled = false;
    const finish = (error?: Error, models?: AgentModel[]) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      output.close();
      child.kill();
      if (error) reject(error);
      else resolve(models ?? []);
    };
    const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
    const timeout = setTimeout(() => finish(new Error("Codex model discovery timed out")), 15_000);

    child.stderr.on("data", (value: Buffer) => { stderr += value.toString(); });
    child.once("error", (error) => finish(error));
    child.once("close", (code) => {
      if (!settled) finish(new Error(stderr.trim() || `Codex app server exited with code ${code ?? 1}`));
    });
    output.on("line", (line) => {
      let message: CodexModelResponse & { id?: number };
      try { message = JSON.parse(line) as CodexModelResponse & { id?: number }; } catch { return; }
      if (message.id === 0) {
        if (message.error) return finish(new Error(message.error.message || "Codex initialization failed"));
        send({ method: "initialized", params: {} });
        send({ method: "model/list", id: 1, params: { limit: 100, includeHidden: false } });
      } else if (message.id === 1) {
        try { finish(undefined, parseCodexModels(message)); } catch (error) {
          finish(error instanceof Error ? error : new Error(String(error)));
        }
      }
    });
    send({ method: "initialize", id: 0, params: { clientInfo: { name: "devoly", title: "Devoly", version: "0.1.0" }, capabilities: null } });
  });
}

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

  listModels(): Promise<AgentModel[]> {
    return discoverCodexModels();
  }

  execute(options: AgentExecutionOptions) {
    return runCommand(
      "codex",
      buildCodexArguments(options),
      {
        cwd: options.cwd,
        stdin: options.prompt,
        onStdout: options.onStdout,
        onStderr: options.onStderr,
      },
    );
  }
}
