export const taskStatuses = [
  "queued",
  "preparing",
  "implementing",
  "creating_pr",
  "reviewing",
  "ready",
  "needs_attention",
  "failed",
] as const;

export type TaskStatus = (typeof taskStatuses)[number];
export type AgentPhase = "implementation" | "review";
export type AgentId = "codex" | "claude";
export type GitProviderId = "github" | "azure" | "gitlab";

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
  status: TaskStatus;
  branch: string | null;
  worktreePath: string | null;
  pullRequestUrl: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentExecution {
  id: string;
  taskId: string;
  phase: AgentPhase;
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
