import { runCommand, requireSuccess } from "../processes/command.js";
import type { ProviderStatus } from "./agent.js";
import type { CreatePullRequestInput, GitProvider } from "./git.js";
import { firstHttpUrl, pullRequestBody, pullRequestTitle } from "./provider-helpers.js";

export class GitHubProvider implements GitProvider {
  readonly id = "github" as const;
  readonly name = "GitHub";

  detect(remoteUrl: string): boolean {
    return /(^|[.@/:])github\.com[/:]/i.test(remoteUrl);
  }

  async checkAuthentication(): Promise<ProviderStatus> {
    try {
      const result = await runCommand("gh", ["auth", "status"], { cwd: process.cwd() });
      return { available: result.exitCode === 0, detail: result.exitCode === 0 ? "Authenticated" : result.stderr.trim() || "Not authenticated" };
    } catch (error) {
      return { available: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async createPullRequest({ repository, task, branch, worktreePath }: CreatePullRequestInput): Promise<string> {
    const result = await requireSuccess(
      "gh",
      ["pr", "create", "--base", repository.baseBranch, "--head", branch, "--title", pullRequestTitle(task), "--body", pullRequestBody(task)],
      { cwd: worktreePath },
    );
    const url = firstHttpUrl(result.stdout);
    if (!url) throw new Error(`GitHub CLI did not return a pull request URL: ${result.stdout.trim()}`);
    return url;
  }
}
