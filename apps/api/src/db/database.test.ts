import { describe, expect, it } from "vitest";
import { AppDatabase } from "./database.js";

describe("project updates", () => {
  it("updates project fields while preserving existing repository identity", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "Platform",
      defaultAgent: "codex",
      repositories: [
        { name: "Backend", repositoryPath: "/repos/backend", baseBranch: "develop", provider: "github" },
        { name: "Old UI", repositoryPath: "/repos/old-ui", baseBranch: "develop", provider: "gitlab" },
      ],
    });
    const backend = project.repositories.find((repository) => repository.name === "Backend")!;

    const updated = database.updateProject(project.id, {
      name: "Platform Next",
      defaultAgent: "claude",
      repositories: [
        { id: backend.id, name: "API", repositoryPath: "/repos/backend", baseBranch: "main", provider: "azure" },
        { name: "Web", repositoryPath: "/repos/web", baseBranch: "develop", provider: "gitlab" },
      ],
    });

    expect(updated.name).toBe("Platform Next");
    expect(updated.defaultAgent).toBe("claude");
    expect(updated.repositories).toHaveLength(2);
    expect(updated.repositories.find((repository) => repository.name === "API")).toMatchObject({
      id: backend.id,
      repositoryPath: "/repos/backend",
      baseBranch: "main",
      provider: "azure",
    });
    expect(updated.repositories.find((repository) => repository.name === "Web")?.provider).toBe("gitlab");
  });

  it("does not remove a repository referenced by task history", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "Platform",
      defaultAgent: "codex",
      repositories: [
        { name: "Backend", repositoryPath: "/repos/backend", baseBranch: "develop", provider: "github" },
        { name: "Web", repositoryPath: "/repos/web", baseBranch: "develop", provider: "gitlab" },
      ],
    });
    const backend = project.repositories.find((repository) => repository.name === "Backend")!;
    const web = project.repositories.find((repository) => repository.name === "Web")!;
    const task = database.createTask({ projectId: project.id, title: "Ticket", description: "Ticket", agent: "codex" });
    database.createTaskRepositoryRun(task.id, backend, "devoly/ticket", "/worktrees/ticket");

    expect(() => database.updateProject(project.id, {
      name: "Changed name",
      defaultAgent: "claude",
      repositories: [{ ...web }],
    })).toThrow("Backend cannot be removed because it is used by task history");

    const unchanged = database.getProject(project.id)!;
    expect(unchanged.name).toBe("Platform");
    expect(unchanged.repositories).toHaveLength(2);
  });
});

describe("batch task creation", () => {
  it("creates tasks for different projects in one transaction", () => {
    const database = new AppDatabase(":memory:");
    const first = database.createProject({
      name: "First",
      defaultAgent: "codex",
      repositories: [{ name: "First", repositoryPath: "/repos/first", baseBranch: "main", provider: "github" }],
    });
    const second = database.createProject({
      name: "Second",
      defaultAgent: "claude",
      repositories: [{ name: "Second", repositoryPath: "/repos/second", baseBranch: "develop", provider: "azure" }],
    });

    const created = database.createTasks({ tasks: [
      { projectId: first.id, description: "FIRST-1 Backend change", agent: "codex" },
      { projectId: second.id, description: "SECOND-2 Frontend change", agent: "claude", model: "opus", reasoningEffort: "high" },
      { projectId: first.id, description: "FIRST-3 Another change", agent: "claude" },
    ] });

    expect(created).toHaveLength(3);
    expect(created.map((task) => task.projectName)).toEqual(["First", "Second", "First"]);
    expect(database.listTasks()).toHaveLength(3);
    expect(created[1]).toMatchObject({ model: "opus", reasoningEffort: "high" });
  });

  it("rolls back the whole batch if any task cannot be saved", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "First",
      defaultAgent: "codex",
      repositories: [{ name: "First", repositoryPath: "/repos/first", baseBranch: "main", provider: "github" }],
    });

    expect(() => database.createTasks({ tasks: [
      { projectId: project.id, description: "Valid task", agent: "codex" },
      { projectId: "missing", description: "Invalid task", agent: "claude" },
    ] })).toThrow();
    expect(database.listTasks()).toHaveLength(0);
  });
});

describe("queued task changes", () => {
  it("edits and deletes tasks only while they are queued", () => {
    const database = new AppDatabase(":memory:");
    const first = database.createProject({
      name: "First",
      defaultAgent: "codex",
      repositories: [{ name: "First", repositoryPath: "/repos/edit-first", baseBranch: "main", provider: "github" }],
    });
    const second = database.createProject({
      name: "Second",
      defaultAgent: "claude",
      repositories: [{ name: "Second", repositoryPath: "/repos/edit-second", baseBranch: "develop", provider: "gitlab" }],
    });
    const editable = database.createTask({ projectId: first.id, description: "OLD-1 Original", agent: "codex" });

    const updated = database.updateQueuedTask(editable.id, {
      projectId: second.id,
      description: "NEW-2 Updated ticket",
      agent: "claude",
      model: "opus",
      reasoningEffort: "high",
    });
    expect(updated).toMatchObject({
      projectId: second.id,
      projectName: "Second",
      title: "NEW-2 Updated ticket",
      agent: "claude",
      model: "opus",
      reasoningEffort: "high",
    });

    database.updateTask(editable.id, { status: "preparing" });
    expect(database.updateQueuedTask(editable.id, {
      projectId: first.id, description: "Should fail", agent: "codex",
    })).toBeUndefined();
    expect(database.deleteQueuedTask(editable.id)).toBe(false);

    const removable = database.createTask({ projectId: first.id, description: "DELETE-1 Remove", agent: "codex" });
    expect(database.deleteQueuedTask(removable.id)).toBe(true);
    expect(database.getTask(removable.id)).toBeUndefined();

    const scheduled = database.createTask({ projectId: first.id, description: "LOCK-1 Scheduled", agent: "codex" });
    expect(database.lockQueuedTask(scheduled.id)).toBe(true);
    expect(database.lockQueuedTask(scheduled.id)).toBe(false);
    expect(database.updateQueuedTask(scheduled.id, {
      projectId: first.id, description: "Should also fail", agent: "codex",
    })).toBeUndefined();
    expect(database.deleteQueuedTask(scheduled.id)).toBe(false);
  });
});

describe("terminal task actions", () => {
  it("deletes a completed task and all of its stored activity", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "Completed",
      defaultAgent: "codex",
      repositories: [{ name: "App", repositoryPath: "/repos/completed", baseBranch: "main", provider: "github" }],
    });
    const task = database.createTask({ projectId: project.id, description: "DONE-1 Complete", agent: "codex" });
    database.createTaskRepositoryRun(task.id, project.repositories[0]!, "devoly/done-1", "/worktrees/done-1");
    const execution = database.startExecution(task.id, "implementation", null, null);
    database.addLog({ taskId: task.id, executionId: execution.id, phase: "implementation", stream: "stdout", message: "done" });
    database.finishExecution(execution.id, 0);
    database.updateTask(task.id, { status: "ready" });

    expect(database.deleteTask(task.id)).toBe(true);
    expect(database.getTaskDetails(task.id)).toBeUndefined();
    expect(database.deleteTask(task.id)).toBe(false);
  });

  it("replaces work needing attention with a clean queued attempt", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "Retry",
      defaultAgent: "claude",
      repositories: [{ name: "App", repositoryPath: "/repos/retry", baseBranch: "develop", provider: "gitlab" }],
    });
    const task = database.createTask({
      projectId: project.id,
      title: "Retry this work",
      description: "RETRY-1 Try again",
      agent: "claude",
      model: "opus",
      reasoningEffort: "high",
    });
    database.createTaskRepositoryRun(task.id, project.repositories[0]!, "devoly/retry-1", "/worktrees/retry-1");
    const execution = database.startExecution(task.id, "implementation", "opus", "high");
    database.addLog({ taskId: task.id, executionId: execution.id, phase: "implementation", stream: "stderr", message: "failed" });
    database.finishExecution(execution.id, 1);
    database.updateTask(task.id, {
      status: "needs_attention",
      branch: "devoly/retry-1",
      worktreePath: "/worktrees/retry-1",
      pullRequestUrl: "https://example.test/pr/1",
      error: "failed",
    });

    const restarted = database.restartTask(task.id)!;

    expect(database.getTask(task.id)).toBeUndefined();
    expect(restarted).toMatchObject({
      title: "Retry this work",
      description: "RETRY-1 Try again",
      agent: "claude",
      model: "opus",
      reasoningEffort: "high",
      status: "queued",
      branch: null,
      worktreePath: null,
      pullRequestUrl: null,
      error: null,
      startedAt: null,
    });
    expect(restarted.id).not.toBe(task.id);
    expect(database.getTaskDetails(restarted.id)).toMatchObject({ executions: [], logs: [], repositoryRuns: [] });
  });
});

describe("run history", () => {
  it("returns runs in cursor pages and excludes queued work", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "History",
      defaultAgent: "codex",
      repositories: [{ name: "App", repositoryPath: "/repos/history-app", baseBranch: "main", provider: "github" }],
    });
    const tasks = database.createTasks({ tasks: Array.from({ length: 25 }, (_, index) => ({
      projectId: project.id,
      description: `RUN-${index + 1} History task`,
      agent: "codex" as const,
    })) });
    for (const task of tasks) database.updateTask(task.id, { status: "ready" });
    database.createTask({ projectId: project.id, description: "QUEUE-1 Not a run", agent: "codex" });

    const first = database.listRuns();
    expect(first.runs).toHaveLength(20);
    expect(first.nextCursor).not.toBeNull();
    const second = database.listRuns(20, first.nextCursor!);
    expect(second.runs).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.runs, ...second.runs].map((task) => task.id)).size).toBe(25);
    expect([...first.runs, ...second.runs].some((task) => task.title.startsWith("QUEUE-1"))).toBe(false);
  });
});

describe("project deletion", () => {
  it("removes project metadata and history without affecting other projects", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "Disposable",
      defaultAgent: "codex",
      repositories: [{ name: "App", repositoryPath: "/repos/disposable", baseBranch: "main", provider: "github" }],
    });
    const retained = database.createProject({
      name: "Retained",
      defaultAgent: "claude",
      repositories: [{ name: "App", repositoryPath: "/repos/retained", baseBranch: "main", provider: "gitlab" }],
    });
    const task = database.createTask({ projectId: project.id, description: "DELETE-1 Finished", agent: "codex" });
    database.createTaskRepositoryRun(task.id, project.repositories[0]!, "devoly/delete-1", "/worktrees/delete-1");
    const execution = database.startExecution(task.id, "implementation", null, null);
    database.addLog({ taskId: task.id, executionId: execution.id, phase: "implementation", stream: "stdout", message: "done" });
    database.finishExecution(execution.id, 0);
    database.updateTask(task.id, { status: "ready" });

    expect(database.deleteProject(project.id)).toBe(true);
    expect(database.getProject(project.id)).toBeUndefined();
    expect(database.getTask(task.id)).toBeUndefined();
    expect(database.getProject(retained.id)?.name).toBe("Retained");
  });

  it("refuses to delete a project while a task is running or scheduled", () => {
    const database = new AppDatabase(":memory:");
    const project = database.createProject({
      name: "Active",
      defaultAgent: "codex",
      repositories: [{ name: "App", repositoryPath: "/repos/active", baseBranch: "main", provider: "github" }],
    });
    const task = database.createTask({ projectId: project.id, description: "ACTIVE-1 Running", agent: "codex" });
    database.lockQueuedTask(task.id);

    expect(() => database.deleteProject(project.id)).toThrow("running or scheduled task");
    expect(database.getProject(project.id)).toBeDefined();
  });
});
