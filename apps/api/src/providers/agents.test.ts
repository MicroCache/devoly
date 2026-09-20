import { describe, expect, it } from "vitest";
import { buildClaudeArguments, parseClaudeEfforts } from "./claude.js";
import { buildCodexArguments, parseCodexModels } from "./codex.js";

describe("agent model configuration", () => {
  it("passes Codex model and reasoning effort as separate safe arguments", () => {
    expect(buildCodexArguments({ cwd: "/tmp/worktree", model: "gpt-6-astra", reasoningEffort: "xhigh", readOnly: false })).toEqual([
      "exec", "--model", "gpt-6-astra", "--config", "model_reasoning_effort=\"xhigh\"",
      "--json", "--color", "never", "--sandbox", "workspace-write", "--skip-git-repo-check", "--cd", "/tmp/worktree", "-",
    ]);
  });

  it("passes Claude model and effort as separate safe arguments", () => {
    expect(buildClaudeArguments({ model: "opus", reasoningEffort: "high", readOnly: false })).toEqual([
      "--print", "--verbose", "--output-format", "stream-json", "--permission-mode", "acceptEdits",
      "--model", "opus", "--effort", "high",
    ]);
  });

  it("enforces read-only modes for investigation sessions", () => {
    expect(buildCodexArguments({ cwd: "/tmp/worktree", model: null, reasoningEffort: null, readOnly: true })).toContain("read-only");
    expect(buildClaudeArguments({ model: null, reasoningEffort: null, readOnly: true })).toContain("plan");
  });

  it("maps the Codex app-server response into selector options", () => {
    expect(parseCodexModels({ result: { data: [{
      id: "gpt-6-astra",
      displayName: "GPT-6-Astra",
      defaultReasoningEffort: "medium",
      supportedReasoningEfforts: [{ reasoningEffort: "low" }, { reasoningEffort: "xhigh" }],
      isDefault: true,
    }] } })).toEqual([{
      id: "gpt-6-astra",
      name: "GPT-6-Astra",
      defaultEffort: "medium",
      supportedEfforts: ["low", "xhigh"],
      isDefault: true,
    }]);
  });

  it("discovers the effort values supported by the installed Claude CLI", () => {
    expect(parseClaudeEfforts("--effort <level>  Effort level (low, medium, high, max)")).toEqual(["low", "medium", "high", "max"]);
  });
});
