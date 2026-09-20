import Database from "better-sqlite3";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type {
  AgentExecution,
  AgentPhase,
  CreateProjectInput,
  CreateTaskInput,
  Project,
  ProjectRepository,
  Task,
  TaskDetails,
  TaskLog,
  TaskRepositoryRun,
  TaskStatus,
  UpdateProjectInput,
} from "@devoly/shared";
import { nanoid } from "nanoid";
import {
  agentExecutions,
  projectRepositories,
  projects,
  taskLogs,
  taskRepositories,
  tasks,
} from "./schema.js";

type ProjectRow = typeof projects.$inferSelect;
type TaskRow = typeof tasks.$inferSelect;
type TaskRepositoryRow = typeof taskRepositories.$inferSelect;

export class AppDatabase {
  private readonly sqlite: Database.Database;
  private readonly db;

  constructor(path: string) {
    this.sqlite = new Database(path);
    this.sqlite.pragma("journal_mode = WAL");
    this.sqlite.pragma("foreign_keys = ON");
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        repository_path TEXT NOT NULL UNIQUE,
        base_branch TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'github',
        default_agent TEXT NOT NULL DEFAULT 'codex',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS project_repositories (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id),
        name TEXT NOT NULL,
        repository_path TEXT NOT NULL UNIQUE,
        base_branch TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'github'
      );
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        agent TEXT NOT NULL DEFAULT 'codex',
        status TEXT NOT NULL DEFAULT 'queued',
        branch TEXT,
        worktree_path TEXT,
        pull_request_url TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS task_repositories (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL REFERENCES tasks(id),
        project_repository_id TEXT NOT NULL REFERENCES project_repositories(id),
        repository_name TEXT NOT NULL,
        branch TEXT NOT NULL,
        worktree_path TEXT NOT NULL,
        pull_request_url TEXT,
        changed INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS agent_executions (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL REFERENCES tasks(id),
        phase TEXT NOT NULL,
        status TEXT NOT NULL,
        exit_code INTEGER,
        started_at TEXT NOT NULL,
        finished_at TEXT
      );
      CREATE TABLE IF NOT EXISTS task_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL REFERENCES tasks(id),
        execution_id TEXT,
        phase TEXT NOT NULL,
        stream TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS project_repositories_project_idx ON project_repositories(project_id);
      CREATE INDEX IF NOT EXISTS task_repositories_task_idx ON task_repositories(task_id);
      CREATE INDEX IF NOT EXISTS task_logs_task_id_idx ON task_logs(task_id, id);
    `);
    this.ensureColumn("projects", "default_agent", "TEXT NOT NULL DEFAULT 'codex'");
    this.ensureColumn("tasks", "agent", "TEXT NOT NULL DEFAULT 'codex'");
    this.sqlite.exec(`
      INSERT INTO project_repositories (id, project_id, name, repository_path, base_branch, provider)
      SELECT 'legacy-' || id, id, name, repository_path, base_branch, provider
      FROM projects
      WHERE NOT EXISTS (
        SELECT 1 FROM project_repositories repository WHERE repository.project_id = projects.id
      );
    `);
    this.db = drizzle(this.sqlite);
  }

  listProjects(): Project[] {
    return this.db.select().from(projects).orderBy(asc(projects.name)).all().map((row) => this.toProject(row));
  }

  getProject(id: string): Project | undefined {
    const row = this.db.select().from(projects).where(eq(projects.id, id)).get();
    return row ? this.toProject(row) : undefined;
  }

  getProjectRepository(id: string): ProjectRepository | undefined {
    return this.db.select().from(projectRepositories).where(eq(projectRepositories.id, id)).get();
  }

  createProject(input: CreateProjectInput): Project {
    const primaryRepository = input.repositories[0];
    if (!primaryRepository) throw new Error("A project requires at least one repository");
    const id = nanoid();
    const createdAt = new Date().toISOString();
    this.sqlite.transaction(() => {
      this.db.insert(projects).values({
        id,
        name: input.name,
        repositoryPath: primaryRepository.repositoryPath,
        baseBranch: primaryRepository.baseBranch,
        provider: primaryRepository.provider ?? "github",
        defaultAgent: input.defaultAgent,
        createdAt,
      }).run();
      for (const repository of input.repositories) {
        this.db.insert(projectRepositories).values({
          id: nanoid(),
          projectId: id,
          name: repository.name,
          repositoryPath: repository.repositoryPath,
          baseBranch: repository.baseBranch,
          provider: repository.provider ?? "github",
        }).run();
      }
    })();
    return this.getProject(id)!;
  }

  updateProject(id: string, input: UpdateProjectInput): Project {
    const primaryRepository = input.repositories[0];
    if (!primaryRepository) throw new Error("A project requires at least one repository");
    const existing = this.db.select().from(projectRepositories)
      .where(eq(projectRepositories.projectId, id)).all();
    if (!this.getProject(id)) throw new Error(`Project ${id} does not exist`);

    this.sqlite.transaction(() => {
      const existingById = new Map(existing.map((repository) => [repository.id, repository]));
      const retainedIds = new Set<string>();

      for (const repository of input.repositories) {
        if (repository.id) {
          if (!existingById.has(repository.id)) {
            throw new Error(`${repository.name}: repository does not belong to this project`);
          }
          retainedIds.add(repository.id);
          this.db.update(projectRepositories).set({
            name: repository.name,
            repositoryPath: repository.repositoryPath,
            baseBranch: repository.baseBranch,
            provider: repository.provider ?? "github",
          }).where(eq(projectRepositories.id, repository.id)).run();
        } else {
          this.db.insert(projectRepositories).values({
            id: nanoid(),
            projectId: id,
            name: repository.name,
            repositoryPath: repository.repositoryPath,
            baseBranch: repository.baseBranch,
            provider: repository.provider ?? "github",
          }).run();
        }
      }

      for (const repository of existing) {
        if (retainedIds.has(repository.id)) continue;
        const historicalRun = this.db.select({ id: taskRepositories.id }).from(taskRepositories)
          .where(eq(taskRepositories.projectRepositoryId, repository.id)).get();
        if (historicalRun) {
          throw new Error(`${repository.name} cannot be removed because it is used by task history`);
        }
        this.db.delete(projectRepositories).where(eq(projectRepositories.id, repository.id)).run();
      }

      this.db.update(projects).set({
        name: input.name,
        defaultAgent: input.defaultAgent,
        repositoryPath: primaryRepository.repositoryPath,
        baseBranch: primaryRepository.baseBranch,
        provider: primaryRepository.provider ?? "github",
      }).where(eq(projects.id, id)).run();
    })();

    return this.getProject(id)!;
  }

  listTasks(): Task[] {
    const rows = this.db
      .select({ task: tasks, projectName: projects.name })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .orderBy(desc(tasks.createdAt))
      .all();
    return rows.map(({ task, projectName }) => this.toTask(task, projectName));
  }

  getTask(id: string): Task | undefined {
    const row = this.db
      .select({ task: tasks, projectName: projects.name })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(eq(tasks.id, id))
      .get();
    return row ? this.toTask(row.task, row.projectName) : undefined;
  }

  createTask(input: CreateTaskInput): Task {
    const now = new Date().toISOString();
    const firstLine = input.description.split("\n").find((line) => line.trim())?.trim() ?? "Untitled task";
    const row: TaskRow = {
      id: nanoid(),
      projectId: input.projectId,
      title: input.title?.trim() || firstLine.slice(0, 120),
      description: input.description.trim(),
      agent: input.agent,
      status: "queued",
      branch: null,
      worktreePath: null,
      pullRequestUrl: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.db.insert(tasks).values(row).run();
    return this.getTask(row.id)!;
  }

  updateTask(id: string, values: Partial<Pick<TaskRow, "status" | "branch" | "worktreePath" | "pullRequestUrl" | "error">>): Task {
    this.db.update(tasks).set({ ...values, updatedAt: new Date().toISOString() }).where(eq(tasks.id, id)).run();
    const task = this.getTask(id);
    if (!task) throw new Error(`Task ${id} does not exist`);
    return task;
  }

  createTaskRepositoryRun(taskId: string, repository: ProjectRepository, branch: string, worktreePath: string): TaskRepositoryRun {
    const row: TaskRepositoryRow = {
      id: nanoid(), taskId, projectRepositoryId: repository.id, repositoryName: repository.name,
      branch, worktreePath, pullRequestUrl: null, changed: false,
    };
    this.db.insert(taskRepositories).values(row).run();
    return row;
  }

  updateTaskRepositoryRun(id: string, values: Partial<Pick<TaskRepositoryRow, "pullRequestUrl" | "changed">>): void {
    this.db.update(taskRepositories).set(values).where(eq(taskRepositories.id, id)).run();
  }

  listTaskRepositoryRuns(taskId: string): TaskRepositoryRun[] {
    return this.db.select().from(taskRepositories)
      .where(eq(taskRepositories.taskId, taskId)).orderBy(asc(taskRepositories.repositoryName)).all();
  }

  getQueuedTasks(): Task[] {
    return this.listTasks().filter((task) => task.status === "queued").reverse();
  }

  reconcileInterruptedTasks(): void {
    const active: TaskStatus[] = ["preparing", "implementing", "creating_pr", "reviewing"];
    this.db.update(tasks).set({
      status: "needs_attention",
      error: "Devoly restarted while this task was running. Inspect the worktrees before continuing.",
      updatedAt: new Date().toISOString(),
    }).where(inArray(tasks.status, active)).run();
    this.db.update(agentExecutions).set({
      status: "failed", finishedAt: new Date().toISOString(),
    }).where(eq(agentExecutions.status, "running")).run();
  }

  startExecution(taskId: string, phase: AgentPhase): AgentExecution {
    const execution: AgentExecution = {
      id: nanoid(), taskId, phase, status: "running", exitCode: null,
      startedAt: new Date().toISOString(), finishedAt: null,
    };
    this.db.insert(agentExecutions).values(execution).run();
    return execution;
  }

  finishExecution(id: string, exitCode: number): void {
    this.db.update(agentExecutions).set({
      status: exitCode === 0 ? "succeeded" : "failed", exitCode, finishedAt: new Date().toISOString(),
    }).where(eq(agentExecutions.id, id)).run();
  }

  addLog(input: Omit<TaskLog, "id" | "createdAt">): TaskLog {
    const createdAt = new Date().toISOString();
    const result = this.db.insert(taskLogs).values({ ...input, createdAt }).run();
    return { ...input, id: Number(result.lastInsertRowid), createdAt };
  }

  getTaskDetails(id: string): TaskDetails | undefined {
    const task = this.getTask(id);
    if (!task) return undefined;
    const executions = this.db.select().from(agentExecutions)
      .where(eq(agentExecutions.taskId, id)).orderBy(asc(agentExecutions.startedAt)).all();
    const logs = this.db.select().from(taskLogs)
      .where(eq(taskLogs.taskId, id)).orderBy(asc(taskLogs.id)).all();
    return { ...task, executions, logs, repositoryRuns: this.listTaskRepositoryRuns(id) };
  }

  private toProject(row: ProjectRow): Project {
    const repositories = this.db.select().from(projectRepositories)
      .where(eq(projectRepositories.projectId, row.id)).orderBy(asc(projectRepositories.name)).all();
    return { id: row.id, name: row.name, defaultAgent: row.defaultAgent, repositories, createdAt: row.createdAt };
  }

  private toTask(row: TaskRow, projectName: string): Task {
    return { ...row, projectName };
  }

  private ensureColumn(table: "projects" | "tasks", column: string, definition: string): void {
    const columns = this.sqlite.pragma(`table_info(${table})`) as Array<{ name: string }>;
    if (!columns.some((item) => item.name === column)) {
      this.sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
}
