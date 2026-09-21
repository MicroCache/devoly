export const taskStatuses = [
  "queued",
  "preparing",
  "implementing",
  "investigating",
  "creating_pr",
  "reviewing",
  "ready",
  "needs_attention",
  "failed",
] as const;

export type TaskStatus = (typeof taskStatuses)[number];
export type AgentPhase = "implementation" | "investigation" | "review";
export type AgentId = "codex" | "claude";
export type TaskAction = "implement" | "investigate" | "review";
export type GitProviderId = "github" | "azure" | "gitlab";
export type ReasoningEffort = "low" | "medium" | "high" | "xhigh" | "max" | "ultra" | "ultracode";

export interface AgentModel {
  id: string;
  name: string;
  defaultEffort: ReasoningEffort | null;
  supportedEfforts: ReasoningEffort[];
  isDefault: boolean;
}

export interface AgentModelCatalog {
  agent: AgentId;
  models: AgentModel[];
  fetchedAt: string;
  stale: boolean;
  error?: string;
}

export interface ProjectRepository {
  id: string;
  projectId: string;
  name: string;
  repositoryPath: string;
  baseBranch: string;
  provider: GitProviderId;
}

export interface Project {
  id: string;
  name: string;
  defaultAgent: AgentId;
  repositories: ProjectRepository[];
  createdAt: string;
}

export interface Task {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  description: string;
  agent: AgentId;
  action: TaskAction;
  model: string | null;
  reasoningEffort: ReasoningEffort | null;
  status: TaskStatus;
  branch: string | null;
  worktreePath: string | null;
  pullRequestUrl: string | null;
  error: string | null;
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentExecution {
  id: string;
  taskId: string;
  phase: AgentPhase;
  model: string | null;
  reasoningEffort: ReasoningEffort | null;
  status: "running" | "succeeded" | "failed";
  exitCode: number | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface TaskLog {
  id: number;
  taskId: string;
  executionId: string | null;
  phase: AgentPhase | "system";
  stream: "stdout" | "stderr" | "system";
  message: string;
  createdAt: string;
}

export interface TaskDetails extends Task {
  executions: AgentExecution[];
  logs: TaskLog[];
  repositoryRuns: TaskRepositoryRun[];
}

export interface RunsPage {
  runs: Task[];
  nextCursor: string | null;
}

export interface CreateProjectInput {
  name: string;
  defaultAgent: AgentId;
  repositories: Array<{
    id?: string;
    name: string;
    repositoryPath: string;
    baseBranch: string;
    provider?: GitProviderId;
  }>;
}

export type UpdateProjectInput = CreateProjectInput;

export interface CreateTaskInput {
  projectId: string;
  title?: string;
  description: string;
  agent: AgentId;
  action?: TaskAction;
  model?: string | null;
  reasoningEffort?: ReasoningEffort | null;
}

export type UpdateTaskInput = CreateTaskInput;

export interface CreateTasksInput {
  tasks: CreateTaskInput[];
}

export interface TaskRepositoryRun {
  id: string;
  taskId: string;
  projectRepositoryId: string;
  repositoryName: string;
  branch: string;
  worktreePath: string;
  pullRequestUrl: string | null;
  changed: boolean;
}

export type LiveEvent =
  | { type: "task.updated"; task: Task }
  | { type: "task.log"; log: TaskLog };
