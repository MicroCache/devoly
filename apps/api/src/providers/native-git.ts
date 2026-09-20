import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { ProjectRepository, Task } from "@devoly/shared";
import { requireSuccess, runCommand } from "../processes/command.js";
import type { GitWorkspace, PreparedWorktree } from "./git.js";

function ticketKey(task: Task): string {
  return task.description.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0] ?? task.title.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0] ?? "task";
}

function safeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "task";
}

export class NativeGitWorkspace implements GitWorkspace {
  async prepareWorktree(repository: ProjectRepository, task: Task, worktreePath: string): Promise<PreparedWorktree> {
    await requireSuccess("git", ["rev-parse", "--is-inside-work-tree"], { cwd: repository.repositoryPath });
    await requireSuccess("git", ["fetch", "origin", repository.baseBranch], { cwd: repository.repositoryPath });
    const branch = `devoly/${safeName(ticketKey(task))}-${task.id.slice(0, 6).toLowerCase()}`;
    await mkdir(dirname(worktreePath), { recursive: true });
    await requireSuccess(
      "git",
      ["worktree", "add", "-b", branch, worktreePath, `origin/${repository.baseBranch}`],
      { cwd: repository.repositoryPath },
    );
    return { path: worktreePath, branch };
  }

  async prepareReadOnlyWorktree(repository: ProjectRepository, worktreePath: string): Promise<PreparedWorktree> {
    await requireSuccess("git", ["rev-parse", "--is-inside-work-tree"], { cwd: repository.repositoryPath });
    const remoteRef = `refs/remotes/origin/${repository.baseBranch}`;
    const remoteExists = await runCommand("git", ["show-ref", "--verify", "--quiet", remoteRef], { cwd: repository.repositoryPath });
    const sourceRef = remoteExists.exitCode === 0 ? remoteRef : repository.baseBranch;
    await requireSuccess("git", ["rev-parse", "--verify", sourceRef], { cwd: repository.repositoryPath });
    await mkdir(dirname(worktreePath), { recursive: true });
    await requireSuccess(
      "git",
      ["worktree", "add", "--detach", worktreePath, sourceRef],
      { cwd: repository.repositoryPath },
    );
    return { path: worktreePath, branch: repository.baseBranch };
  }

  async hasChanges(worktreePath: string): Promise<boolean> {
    const status = await requireSuccess("git", ["status", "--porcelain"], { cwd: worktreePath });
    return Boolean(status.stdout.trim());
  }

  async commitAndPushIfChanged(worktreePath: string, branch: string, message: string): Promise<boolean> {
    if (!(await this.hasChanges(worktreePath))) return false;
    await requireSuccess("git", ["add", "--all"], { cwd: worktreePath });
    await requireSuccess("git", ["commit", "-m", message], { cwd: worktreePath });
    await requireSuccess("git", ["push", "--set-upstream", "origin", branch], { cwd: worktreePath });
    return true;
  }
}
