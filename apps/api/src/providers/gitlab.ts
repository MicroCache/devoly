import { access } from "node:fs/promises";
import { join } from "node:path";
import { runCommand, requireSuccess } from "../processes/command.js";
import type { ProviderStatus } from "./agent.js";
import type { CreatePullRequestInput, GitProvider } from "./git.js";
import { firstHttpUrl, pullRequestBody, pullRequestTitle } from "./provider-helpers.js";

type GitLabProbe = (url: string, init: RequestInit) => Promise<{ headers: Pick<Headers, "get"> }>;

export class GitLabProvider implements GitProvider {
  readonly id = "gitlab" as const;
  readonly name = "GitLab";

  constructor(private readonly probe: GitLabProbe = (url, init) => fetch(url, init)) {}

  async detect(remoteUrl: string, repositoryPath?: string): Promise<boolean> {
    if (/(^|[.@/:])gitlab\.com[/:]/i.test(remoteUrl)) return true;
    if (/(^|[.@/:])github\.com[/:]|dev\.azure\.com|\.visualstudio\.com/i.test(remoteUrl)) return false;
    if (repositoryPath) {
      try {
        await access(join(repositoryPath, ".gitlab-ci.yml"));
        return true;
      } catch {
        // Fall through to server metadata detection.
      }
    }
    const origin = remoteWebOrigin(remoteUrl);
    if (!origin) return false;
    try {
      const response = await this.probe(origin, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(5_000),
      });
      return response.headers.get("x-gitlab-meta") !== null;
    } catch {
      return false;
    }
  }

  async checkAuthentication(repository?: CreatePullRequestInput["repository"]): Promise<ProviderStatus> {
    try {
      let hostname: string | null = null;
      if (repository) {
        const remote = await runCommand("git", ["remote", "get-url", "origin"], { cwd: repository.repositoryPath });
        if (remote.exitCode === 0) hostname = remoteHostname(remote.stdout.trim());
      }
      const result = await runCommand("glab", hostname
        ? ["api", "user", "--hostname", hostname, "--silent"]
        : ["auth", "status"], {
        cwd: repository?.repositoryPath ?? process.cwd(),
      });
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

function remoteWebOrigin(remoteUrl: string): string | null {
  try {
    const parsed = new URL(remoteUrl);
    if (!parsed.hostname) return null;
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.origin;
    return `https://${parsed.hostname}`;
  } catch {
    const scpHost = remoteUrl.match(/^(?:[^@/:]+@)?([^/:]+):/)?.[1];
    return scpHost ? `https://${scpHost}` : null;
  }
}

function remoteHostname(remoteUrl: string): string | null {
  try {
    return new URL(remoteUrl).hostname || null;
  } catch {
    return remoteUrl.match(/^(?:[^@/:]+@)?([^/:]+):/)?.[1] ?? null;
  }
}
