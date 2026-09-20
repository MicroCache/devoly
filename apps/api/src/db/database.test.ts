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
