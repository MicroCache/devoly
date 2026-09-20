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
