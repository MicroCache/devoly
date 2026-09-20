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
  ])("detects %s remotes", (provider, remote) => {
    expect(provider.detect(remote)).toBe(true);
  });

  it("does not misclassify providers", () => {
    expect(github.detect("https://dev.azure.com/acme/project/_git/api")).toBe(false);
    expect(azure.detect("https://gitlab.com/acme/api.git")).toBe(false);
    expect(gitlab.detect("https://github.com/acme/api.git")).toBe(false);
  });
});
