import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  repositoryPath: text("repository_path").notNull().unique(),
  baseBranch: text("base_branch").notNull(),
  provider: text("provider", { enum: ["github", "azure", "gitlab"] }).notNull().default("github"),
  defaultAgent: text("default_agent", { enum: ["codex", "claude"] }).notNull().default("codex"),
  createdAt: text("created_at").notNull(),
});

export const projectRepositories = sqliteTable("project_repositories", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  name: text("name").notNull(),
  repositoryPath: text("repository_path").notNull().unique(),
  baseBranch: text("base_branch").notNull(),
  provider: text("provider", { enum: ["github", "azure", "gitlab"] }).notNull().default("github"),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  agent: text("agent", { enum: ["codex", "claude"] }).notNull().default("codex"),
  action: text("action", { enum: ["implement", "investigate", "review"] }).notNull().default("implement"),
  model: text("model"),
  reasoningEffort: text("reasoning_effort", { enum: ["low", "medium", "high", "xhigh", "max", "ultra", "ultracode"] }),
  status: text("status", {
    enum: [
      "queued",
      "preparing",
      "implementing",
      "investigating",
      "creating_pr",
      "reviewing",
      "ready",
      "needs_attention",
      "failed",
    ],
  }).notNull().default("queued"),
  branch: text("branch"),
  worktreePath: text("worktree_path"),
  pullRequestUrl: text("pull_request_url"),
  error: text("error"),
  startedAt: text("started_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const taskRepositories = sqliteTable("task_repositories", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => tasks.id),
  projectRepositoryId: text("project_repository_id").notNull().references(() => projectRepositories.id),
  repositoryName: text("repository_name").notNull(),
  branch: text("branch").notNull(),
  worktreePath: text("worktree_path").notNull(),
  pullRequestUrl: text("pull_request_url"),
  changed: integer("changed", { mode: "boolean" }).notNull().default(false),
});

export const agentExecutions = sqliteTable("agent_executions", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => tasks.id),
  phase: text("phase", { enum: ["implementation", "investigation", "review"] }).notNull(),
  model: text("model"),
  reasoningEffort: text("reasoning_effort", { enum: ["low", "medium", "high", "xhigh", "max", "ultra", "ultracode"] }),
  status: text("status", { enum: ["running", "succeeded", "failed"] }).notNull(),
  exitCode: integer("exit_code"),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at"),
});

export const agentModelCatalogs = sqliteTable("agent_model_catalogs", {
  agent: text("agent", { enum: ["codex", "claude"] }).primaryKey(),
  modelsJson: text("models_json").notNull(),
  fetchedAt: text("fetched_at").notNull(),
});

export const taskLogs = sqliteTable("task_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  taskId: text("task_id").notNull().references(() => tasks.id),
  executionId: text("execution_id"),
  phase: text("phase", { enum: ["implementation", "investigation", "review", "system"] }).notNull(),
  stream: text("stream", { enum: ["stdout", "stderr", "system"] }).notNull(),
  message: text("message").notNull(),
  createdAt: text("created_at").notNull(),
});
