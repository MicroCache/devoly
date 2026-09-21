import type { GitProviderId, ProjectRepository, Task } from "@devoly/shared";
import type { ProviderStatus } from "./agent.js";

export interface PreparedWorktree {
  path: string;
  branch: string;
  reusedDependencies?: string[];
}

export interface CreatePullRequestInput {
  repository: ProjectRepository;
  task: Task;
  branch: string;
  worktreePath: string;
}

export interface GitWorkspace {
  prepareWorktree(repository: ProjectRepository, task: Task, worktreePath: string): Promise<PreparedWorktree>;
  prepareReadOnlyWorktree(repository: ProjectRepository, worktreePath: string): Promise<PreparedWorktree>;
  hasChanges(worktreePath: string): Promise<boolean>;
  commitAndPushIfChanged(worktreePath: string, branch: string, message: string): Promise<boolean>;
}

export interface GitProvider {
  readonly id: GitProviderId;
  readonly name: string;
  detect(remoteUrl: string, repositoryPath?: string): boolean | Promise<boolean>;
  checkAuthentication(repository?: ProjectRepository): Promise<ProviderStatus>;
  createPullRequest(input: CreatePullRequestInput): Promise<string>;
}
