import { runCommand, requireSuccess } from "../processes/command.js";
import type { ProviderStatus } from "./agent.js";
import type { CreatePullRequestInput, GitProvider } from "./git.js";
import { firstHttpUrl, pullRequestBody, pullRequestTitle } from "./provider-helpers.js";

interface AzurePullRequestOutput {
  pullRequestId?: number;
  url?: string;
  repository?: { webUrl?: string };
}

export class AzureReposProvider implements GitProvider {
  readonly id = "azure" as const;
  readonly name = "Azure Repos";

  detect(remoteUrl: string): boolean {
    return /dev\.azure\.com|\.visualstudio\.com/i.test(remoteUrl);
  }

  async checkAuthentication(): Promise<ProviderStatus> {
    try {
      const args = process.env.AZURE_DEVOPS_EXT_PAT
        ? ["extension", "show", "--name", "azure-devops", "--output", "none"]
        : ["account", "get-access-token", "--resource", "499b84ac-1321-427f-aa17-267ca6975798", "--output", "none"];
      const result = await runCommand("az", args, { cwd: process.cwd() });
      return { available: result.exitCode === 0, detail: result.exitCode === 0 ? "Authenticated" : result.stderr.trim() || "Not authenticated" };
    } catch (error) {
      return { available: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async createPullRequest({ repository, task, branch, worktreePath }: CreatePullRequestInput): Promise<string> {
    const result = await requireSuccess(
      "az",
      ["repos", "pr", "create", "--source-branch", branch, "--target-branch", repository.baseBranch, "--title", pullRequestTitle(task), "--description", pullRequestBody(task), "--output", "json"],
      { cwd: worktreePath },
    );
    try {
      const output = JSON.parse(result.stdout) as AzurePullRequestOutput;
      if (output.repository?.webUrl && output.pullRequestId) return `${output.repository.webUrl}/pullrequest/${output.pullRequestId}`;
      if (output.url) return output.url;
    } catch {
      // Fall back to a URL in CLI output.
    }
    const url = firstHttpUrl(result.stdout);
    if (!url) throw new Error(`Azure CLI did not return a pull request URL: ${result.stdout.trim()}`);
    return url;
  }
}
