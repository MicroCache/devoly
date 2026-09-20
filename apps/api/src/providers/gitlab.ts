import { runCommand, requireSuccess } from "../processes/command.js";
import type { ProviderStatus } from "./agent.js";
import type { CreatePullRequestInput, GitProvider } from "./git.js";
import { firstHttpUrl, pullRequestBody, pullRequestTitle } from "./provider-helpers.js";

export class GitLabProvider implements GitProvider {
  readonly id = "gitlab" as const;
  readonly name = "GitLab";

  detect(remoteUrl: string): boolean {
    return /(^|[.@/:])gitlab\.com[/:]/i.test(remoteUrl);
  }

  async checkAuthentication(): Promise<ProviderStatus> {
    try {
      const result = await runCommand("glab", ["auth", "status"], { cwd: process.cwd() });
      return { available: result.exitCode === 0, detail: result.exitCode === 0 ? "Authenticated" : result.stderr.trim() || "Not authenticated" };
    } catch (error) {
      return { available: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async createPullRequest({ repository, task, branch, worktreePath }: CreatePullRequestInput): Promise<string> {
    const result = await requireSuccess(
      "glab",
      ["mr", "create", "--source-branch", branch, "--target-branch", repository.baseBranch, "--title", pullRequestTitle(task), "--description", pullRequestBody(task), "--yes"],
      { cwd: worktreePath },
    );
    const url = firstHttpUrl(result.stdout);
    if (!url) throw new Error(`GitLab CLI did not return a merge request URL: ${result.stdout.trim()}`);
    return url;
  }
}
