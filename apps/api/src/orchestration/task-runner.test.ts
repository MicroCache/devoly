import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { AgentId, AgentModel } from "@devoly/shared";
import type { AgentExecutionOptions, AgentProvider, ProviderStatus } from "../providers/agent.js";
import type { CreatePullRequestInput, GitProvider, GitWorkspace, PreparedWorktree } from "../providers/git.js";
import { AppDatabase } from "../db/database.js";
import { EventBus } from "../events.js";
import { TaskRunner } from "./task-runner.js";

class FakeAgent implements AgentProvider {
  readonly calls: string[] = [];
  readonly prompts: string[] = [];
  readonly workingDirectories: string[] = [];
  readonly readOnly: boolean[] = [];

  constructor(readonly id: AgentId, readonly name: string) {}

  checkAvailability(): Promise<ProviderStatus> {
    return Promise.resolve({ available: true, detail: "fake" });
  }

  listModels(): Promise<AgentModel[]> {
    return Promise.resolve([]);
  }

  async execute(options: AgentExecutionOptions) {
    this.calls.push(options.phase);
    this.prompts.push(options.prompt);
    this.workingDirectories.push(options.cwd);
    this.readOnly.push(options.readOnly);
    options.onStdout(`${options.phase} output`);
    return { exitCode: 0, stdout: "ok", stderr: "" };
  }
}

class FakeGit implements GitWorkspace {
  readonly calls: string[] = [];
  readonly changes = [true, true, false, false];

  prepareWorktree(_repository: CreatePullRequestInput["repository"], _task: CreatePullRequestInput["task"], worktreePath: string): Promise<PreparedWorktree> {
    this.calls.push("prepare");
    return Promise.resolve({ path: worktreePath, branch: "devoly/DEV-1-test" });
  }
  prepareReadOnlyWorktree(repository: CreatePullRequestInput["repository"], worktreePath: string): Promise<PreparedWorktree> {
    this.calls.push("prepare-read-only");
    return Promise.resolve({ path: worktreePath, branch: repository.baseBranch });
  }
  hasChanges(): Promise<boolean> {
    return Promise.resolve(this.changes.shift() ?? false);
  }
  commitAndPushIfChanged(): Promise<boolean> {
    this.calls.push("push");
    return Promise.resolve(true);
  }
}

class FakeGitProvider implements GitProvider {
  readonly id = "github" as const;
  readonly name = "GitHub";
  readonly calls: string[] = [];

  detect(): boolean { return true; }
  checkAuthentication(): Promise<ProviderStatus> { return Promise.resolve({ available: true, detail: "fake" }); }
  createPullRequest(input: CreatePullRequestInput): Promise<string> {
    this.calls.push("pull-request");
    return Promise.resolve(`https://github.com/example/${input.repository.name}/pull/1`);
  }
}

describe("TaskRunner", () => {
  let database: AppDatabase;
  let codex: FakeAgent;
  let claude: FakeAgent;
  let git: FakeGit;
  let provider: FakeGitProvider;

  beforeEach(async () => {
    const directory = await mkdtemp(join(tmpdir(), "devoly-test-"));
    database = new AppDatabase(join(directory, "test.db"));
    codex = new FakeAgent("codex", "Codex");
    claude = new FakeAgent("claude", "Claude");
    git = new FakeGit();
    provider = new FakeGitProvider();
  });

  it("uses one agent session per phase across multiple repositories and creates a PR for each changed repository", async () => {
    const project = database.createProject({
      name: "Example",
      defaultAgent: "codex",
      repositories: [
        { name: "Frontend", repositoryPath: "/tmp/frontend", baseBranch: "develop" },
        { name: "Backend", repositoryPath: "/tmp/backend", baseBranch: "main" },
      ],
    });
    const task = database.createTask({
      projectId: project.id,
      description: "DEV-1 Fix the example",
      agent: "codex",
      model: "gpt-6-astra",
      reasoningEffort: "xhigh",
    });
    const runner = new TaskRunner(database, new EventBus(), { codex, claude }, git, {
      github: provider, azure: provider, gitlab: provider,
    });

    await runner.run(task.id);

    const result = database.getTaskDetails(task.id)!;
    expect(result.status).toBe("ready");
    expect(result.pullRequestUrl).toContain("https://github.com/example/");
    expect(codex.calls).toEqual(["implementation", "review"]);
    expect(result.model).toBe("gpt-6-astra");
    expect(result.reasoningEffort).toBe("xhigh");
    expect(result.executions.every((execution) => execution.model === "gpt-6-astra" && execution.reasoningEffort === "xhigh")).toBe(true);
    expect(claude.calls).toEqual([]);
    expect(new Set(codex.workingDirectories).size).toBe(1);
    expect(codex.prompts[0]).toContain("Frontend");
    expect(codex.prompts[0]).toContain("Backend");
    expect(git.calls).toEqual(["prepare", "prepare", "push", "push"]);
    expect(provider.calls).toEqual(["pull-request", "pull-request"]);
    expect(result.repositoryRuns).toHaveLength(2);
    expect(result.repositoryRuns.every((repository) => repository.pullRequestUrl)).toBe(true);
    expect(result.executions.map((execution) => [execution.phase, execution.status])).toEqual([
      ["implementation", "succeeded"],
      ["review", "succeeded"],
    ]);
  });

  it("runs the ticket with Claude when Claude is selected", async () => {
    git.changes.splice(0, git.changes.length, true, false);
    const project = database.createProject({
      name: "Claude Project",
      defaultAgent: "claude",
      repositories: [{ name: "API", repositoryPath: "/tmp/claude-api", baseBranch: "develop" }],
    });
    const task = database.createTask({ projectId: project.id, description: "DEV-2 Use Claude", agent: "claude" });
    const runner = new TaskRunner(database, new EventBus(), { codex, claude }, git, {
      github: provider, azure: provider, gitlab: provider,
    });

    await runner.run(task.id);

    expect(database.getTask(task.id)?.status).toBe("ready");
    expect(claude.calls).toEqual(["implementation", "review"]);
    expect(codex.calls).toEqual([]);
  });

  it.each([
    { action: "investigate" as const, phase: "investigation", prompt: "Proposed implementation plan" },
    { action: "review" as const, phase: "review", prompt: "read-only code review" },
  ])("runs $action as one read-only session without publishing changes", async ({ action, phase, prompt }) => {
    const project = database.createProject({
      name: "Read Only",
      defaultAgent: "codex",
      repositories: [{ name: "API", repositoryPath: "/tmp/read-only-api", baseBranch: "develop" }],
    });
    const task = database.createTask({
      projectId: project.id,
      description: "DEV-3 Analyze the behavior",
      agent: "codex",
      action,
    });
    const runner = new TaskRunner(database, new EventBus(), { codex, claude }, git, {
      github: provider, azure: provider, gitlab: provider,
    });

    await runner.run(task.id);

    const result = database.getTaskDetails(task.id)!;
    expect(result.status).toBe("ready");
    expect(result.pullRequestUrl).toBeNull();
    expect(codex.calls).toEqual([phase]);
    expect(codex.readOnly).toEqual([true]);
    expect(codex.prompts[0]).toContain(prompt);
    expect(git.calls).toEqual(["prepare-read-only"]);
    expect(provider.calls).toEqual([]);
    expect(result.repositoryRuns[0]).toMatchObject({ branch: "develop", changed: false, pullRequestUrl: null });
  });
});
