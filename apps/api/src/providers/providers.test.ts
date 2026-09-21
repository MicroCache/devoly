import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AzureReposProvider } from "./azure-repos.js";
import { GitHubProvider } from "./github.js";
import { GitLabProvider } from "./gitlab.js";

describe("Git provider detection", () => {
  const github = new GitHubProvider();
  const azure = new AzureReposProvider();
  const gitlab = new GitLabProvider();

  it.each([
    [github, "https://github.com/acme/api.git"],
    [github, "git@github.com:acme/api.git"],
    [azure, "https://dev.azure.com/acme/platform/_git/api"],
    [azure, "git@ssh.dev.azure.com:v3/acme/platform/api"],
    [azure, "https://acme.visualstudio.com/platform/_git/api"],
    [gitlab, "https://gitlab.com/acme/api.git"],
    [gitlab, "git@gitlab.com:acme/api.git"],
  ])("detects %s remotes", async (provider, remote) => {
    expect(await provider.detect(remote)).toBe(true);
  });

  it("does not misclassify providers", async () => {
    expect(await github.detect("https://dev.azure.com/acme/project/_git/api")).toBe(false);
    expect(await azure.detect("https://gitlab.com/acme/api.git")).toBe(false);
    expect(await gitlab.detect("https://github.com/acme/api.git")).toBe(false);
  });

  it("detects a self-hosted GitLab remote from server metadata", async () => {
    const requests: string[] = [];
    const selfHosted = new GitLabProvider(async (url) => {
      requests.push(url);
      return { headers: new Headers({ "x-gitlab-meta": '{"version":"1"}' }) };
    });

    expect(await selfHosted.detect("https://git.example.test/group/project.git")).toBe(true);
    expect(requests).toEqual(["https://git.example.test"]);
  });

  it("detects a self-hosted GitLab repository locally when its server blocks anonymous probes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "devoly-gitlab-"));
    await writeFile(join(directory, ".gitlab-ci.yml"), "stages: [test]\n");
    let probed = false;
    const selfHosted = new GitLabProvider(async () => {
      probed = true;
      throw new Error("blocked");
    });

    expect(await selfHosted.detect("https://git.example.test/group/project.git", directory)).toBe(true);
    expect(probed).toBe(false);
  });
});
