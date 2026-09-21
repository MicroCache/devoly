import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ProjectRepository, Task } from "@devoly/shared";
import { requireSuccess } from "../processes/command.js";
import { NativeGitWorkspace } from "./native-git.js";

describe("NativeGitWorkspace dependency reuse", () => {
  it("reuses installed dependencies without exposing the original node_modules as writable", async () => {
    const root = await mkdtemp(join(tmpdir(), "devoly-git-"));
    const repositoryPath = join(root, "repository");
    const remotePath = join(root, "remote.git");
    const worktreePath = join(root, "worktree");
    try {
      await mkdir(repositoryPath);
      await requireSuccess("git", ["init", "--initial-branch=develop"], { cwd: repositoryPath });
      await requireSuccess("git", ["config", "user.name", "Devoly Test"], { cwd: repositoryPath });
      await requireSuccess("git", ["config", "user.email", "devoly@example.test"], { cwd: repositoryPath });
      await writeFile(join(repositoryPath, ".gitignore"), "node_modules\n.venv\n");
      await writeFile(join(repositoryPath, "package.json"), "{}\n");
      await requireSuccess("git", ["add", "."], { cwd: repositoryPath });
      await requireSuccess("git", ["commit", "-m", "Initial"], { cwd: repositoryPath });
      await requireSuccess("git", ["init", "--bare", remotePath], { cwd: root });
      await requireSuccess("git", ["remote", "add", "origin", remotePath], { cwd: repositoryPath });
      await requireSuccess("git", ["push", "-u", "origin", "develop"], { cwd: repositoryPath });

      await mkdir(join(repositoryPath, "node_modules", "example"), { recursive: true });
      await writeFile(join(repositoryPath, "node_modules", "example", "index.js"), "export default true;\n");
      await mkdir(join(repositoryPath, ".venv", "bin"), { recursive: true });
      await writeFile(join(repositoryPath, ".venv", "bin", "python"), "python\n");

      const repository: ProjectRepository = {
        id: "repository-1",
        projectId: "project-1",
        name: "App",
        repositoryPath,
        baseBranch: "develop",
        provider: "github",
      };
      const task = { id: "TASK123", title: "DEV-1 Reuse dependencies", description: "DEV-1 Reuse dependencies" } as Task;
      const result = await new NativeGitWorkspace().prepareWorktree(repository, task, worktreePath);

      expect(result.reusedDependencies).toEqual(["node_modules", ".venv"]);
      expect((await lstat(join(worktreePath, "node_modules"))).isDirectory()).toBe(true);
      expect((await lstat(join(worktreePath, "node_modules", "example"))).isSymbolicLink()).toBe(true);
      expect(await readFile(join(worktreePath, "node_modules", "example", "index.js"), "utf8")).toContain("true");
      expect((await lstat(join(worktreePath, ".venv"))).isSymbolicLink()).toBe(true);

      await mkdir(join(worktreePath, "node_modules", ".vite"));
      await writeFile(join(worktreePath, "node_modules", ".vite", "cache"), "local");
      await expect(lstat(join(repositoryPath, "node_modules", ".vite"))).rejects.toMatchObject({ code: "ENOENT" });

      const identityKeys = ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"] as const;
      const previousIdentity = Object.fromEntries(identityKeys.map((key) => [key, process.env[key]]));
      process.env.GIT_AUTHOR_NAME = "Wrong Author";
      process.env.GIT_AUTHOR_EMAIL = "wrong-author@example.test";
      process.env.GIT_COMMITTER_NAME = "Wrong Committer";
      process.env.GIT_COMMITTER_EMAIL = "wrong-committer@example.test";
      try {
        await writeFile(join(worktreePath, "package.json"), "{\"changed\":true}\n");
        expect(await new NativeGitWorkspace().commitAndPushIfChanged(worktreePath, result.branch, "Automated change")).toBe(true);
        const identity = await requireSuccess("git", ["log", "-1", "--format=%an <%ae>|%cn <%ce>"], { cwd: worktreePath });
        expect(identity.stdout.trim()).toBe("Devoly Test <devoly@example.test>|Devoly Test <devoly@example.test>");
      } finally {
        for (const key of identityKeys) {
          const previous = previousIdentity[key];
          if (previous === undefined) delete process.env[key];
          else process.env[key] = previous;
        }
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
