import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AgentId, AgentPhase, GitProviderId, Project, Task, TaskRepositoryRun } from "@devoly/shared";
import { AppDatabase } from "../db/database.js";
import { EventBus } from "../events.js";
import type { AgentProvider } from "../providers/agent.js";
import type { GitProvider, GitWorkspace } from "../providers/git.js";
import { implementationPrompt, investigationPrompt, reviewPrompt, taskReviewPrompt } from "./prompts.js";

function safeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "repository";
}

export class TaskRunner {
  constructor(
    private readonly database: AppDatabase,
    private readonly events: EventBus,
    private readonly agents: Record<AgentId, AgentProvider>,
    private readonly git: GitWorkspace,
    private readonly gitProviders: Record<GitProviderId, GitProvider>,
  ) {}

  async run(taskId: string): Promise<void> {
    try {
      let task = this.requireTask(taskId);
      const project = this.database.getProject(task.projectId);
      if (!project) throw new Error(`Project ${task.projectId} was not found`);
      if (project.repositories.length === 0) throw new Error("Project has no repositories");
      const agent = this.agents[task.agent];
      if (!agent) throw new Error(`Agent ${task.agent} is not configured`);

      this.updateTask(taskId, { status: "preparing", error: null });

      const agentStatus = await agent.checkAvailability();
      if (!agentStatus.available) throw new Error(`${agent.name} is unavailable: ${agentStatus.detail}`);
      if (task.action === "implement") {
        for (const repository of project.repositories) {
          const provider = this.gitProviders[repository.provider];
          if (!provider) throw new Error(`Git provider ${repository.provider} is not configured`);
          const providerStatus = await provider.checkAuthentication(repository);
          if (!providerStatus.available) throw new Error(`${provider.name} is unavailable: ${providerStatus.detail}`);
        }
      }

      const taskWorkspace = join(homedir(), ".devoly", "tasks", safeName(project.name), task.id);
      await mkdir(taskWorkspace, { recursive: true });
      const readOnly = task.action !== "implement";
      this.systemLog(taskId, `Preparing ${project.repositories.length} isolated ${readOnly ? "read-only " : ""}repository worktree${project.repositories.length === 1 ? "" : "s"}`);

      const repositoryRuns: TaskRepositoryRun[] = [];
      for (const repository of project.repositories) {
        const worktreePath = join(taskWorkspace, `${safeName(repository.name)}-${repository.id.slice(0, 5)}`);
        const worktree = readOnly
          ? await this.git.prepareReadOnlyWorktree(repository, worktreePath)
          : await this.git.prepareWorktree(repository, task, worktreePath);
        repositoryRuns.push(this.database.createTaskRepositoryRun(task.id, repository, worktree.branch, worktree.path));
        const dependencyDetail = worktree.reusedDependencies?.length
          ? `; reused ${worktree.reusedDependencies.join(", ")} from the local repository`
          : "";
        this.systemLog(taskId, `${repository.name} worktree ready from ${repository.baseBranch}${dependencyDetail}`);
      }
      const firstRun = repositoryRuns[0];
      task = this.updateTask(taskId, { branch: firstRun.branch, worktreePath: taskWorkspace });

      if (task.action === "investigate") {
        this.updateTask(taskId, { status: "investigating" });
        this.systemLog(taskId, `Starting one read-only ${this.agentLabel(agent, task)} investigation across all repositories`);
        await this.executeAgent(agent, task, "investigation", taskWorkspace, investigationPrompt(project, task, repositoryRuns), true);
        this.updateTask(taskId, { status: "ready", error: null });
        this.systemLog(taskId, "Investigation and proposed implementation plan completed; no files changed and no pull request created");
        return;
      }

      if (task.action === "review") {
        this.updateTask(taskId, { status: "reviewing" });
        this.systemLog(taskId, `Starting one read-only ${this.agentLabel(agent, task)} review across all repositories`);
        await this.executeAgent(agent, task, "review", taskWorkspace, taskReviewPrompt(project, task, repositoryRuns), true);
        this.updateTask(taskId, { status: "ready", error: null });
        this.systemLog(taskId, "Read-only review completed; no files changed and no pull request created");
        return;
      }

      this.updateTask(taskId, { status: "implementing" });
      this.systemLog(taskId, `Starting one ${this.agentLabel(agent, task)} implementation session across all repositories`);
      await this.executeAgent(agent, task, "implementation", taskWorkspace, implementationPrompt(project, task, repositoryRuns), false);

      this.updateTask(taskId, { status: "creating_pr" });
      this.systemLog(taskId, "Implementation finished; publishing each changed repository");
      const published = await this.publishChanges(project, task, repositoryRuns, false);
      if (published === 0) throw new Error(`${agent.name} completed without changing any repository`);

      task = this.requireTask(taskId);
      this.updateTask(taskId, { status: "reviewing" });
      this.systemLog(taskId, `Starting one fresh ${this.agentLabel(agent, task)} review session across all repositories`);
      await this.executeAgent(agent, task, "review", taskWorkspace, reviewPrompt(project, task, repositoryRuns), false);
      const improved = await this.publishChanges(project, task, repositoryRuns, true);
      this.systemLog(taskId, improved > 0
        ? `Review improvements pushed in ${improved} repositor${improved === 1 ? "y" : "ies"}`
        : "Independent cross-repository review passed without changes");

      this.updateTask(taskId, { status: "ready", error: null });
      this.systemLog(taskId, "Implementation, pull requests, and independent review completed; ready for human review");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.systemLog(taskId, `Stopped: ${message}`);
      this.updateTask(taskId, { status: "needs_attention", error: message });
    }
  }

  private async publishChanges(
    project: Project,
    task: Task,
    runs: TaskRepositoryRun[],
    review: boolean,
  ): Promise<number> {
    let published = 0;
    for (const run of runs) {
      if (!(await this.git.hasChanges(run.worktreePath))) continue;
      const message = review ? `Review fixes for ${task.title}` : task.title;
      await this.git.commitAndPushIfChanged(run.worktreePath, run.branch, message);
      this.database.updateTaskRepositoryRun(run.id, { changed: true });
      run.changed = true;
      published += 1;

      if (!run.pullRequestUrl) {
        const repository = project.repositories.find((item) => item.id === run.projectRepositoryId);
        if (!repository) throw new Error(`Repository ${run.repositoryName} is no longer configured`);
        const provider = this.gitProviders[repository.provider];
        if (!provider) throw new Error(`Git provider ${repository.provider} is not configured`);
        const pullRequestUrl = await provider.createPullRequest({
          repository, task, branch: run.branch, worktreePath: run.worktreePath,
        });
        run.pullRequestUrl = pullRequestUrl;
        this.database.updateTaskRepositoryRun(run.id, { pullRequestUrl });
        if (!this.requireTask(task.id).pullRequestUrl) this.updateTask(task.id, { pullRequestUrl });
        this.systemLog(task.id, `${run.repositoryName} pull request created: ${pullRequestUrl}`);
      }
    }
    return published;
  }

  private async executeAgent(agent: AgentProvider, task: Task, phase: AgentPhase, cwd: string, prompt: string, readOnly: boolean): Promise<void> {
    const execution = this.database.startExecution(task.id, phase, task.model, task.reasoningEffort);
    const write = (stream: "stdout" | "stderr", chunk: string) => {
      const log = this.database.addLog({ taskId: task.id, executionId: execution.id, phase, stream, message: chunk });
      this.events.publish({ type: "task.log", log });
    };
    let exitCode = 1;
    try {
      const result = await agent.execute({
        cwd, phase, prompt, model: task.model, reasoningEffort: task.reasoningEffort, readOnly,
        onStdout: (chunk) => write("stdout", chunk),
        onStderr: (chunk) => write("stderr", chunk),
      });
      exitCode = result.exitCode;
      if (result.exitCode !== 0) throw new Error(`${agent.name} ${phase} session exited with code ${result.exitCode}`);
    } finally {
      this.database.finishExecution(execution.id, exitCode);
    }
  }

  private requireTask(id: string): Task {
    const task = this.database.getTask(id);
    if (!task) throw new Error(`Task ${id} was not found`);
    return task;
  }

  private agentLabel(agent: AgentProvider, task: Task): string {
    const options = [task.model, task.reasoningEffort].filter(Boolean).join(" · ");
    return options ? `${agent.name} (${options})` : agent.name;
  }

  private updateTask(id: string, values: Parameters<AppDatabase["updateTask"]>[1]): Task {
    const task = this.database.updateTask(id, values);
    this.events.publish({ type: "task.updated", task });
    return task;
  }

  private systemLog(taskId: string, message: string): void {
    const log = this.database.addLog({ taskId, executionId: null, phase: "system", stream: "system", message });
    this.events.publish({ type: "task.log", log });
  }
}
