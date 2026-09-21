# Devoly

Local execution control for running independent Codex or Claude tasks across multiple repositories.

## Development

```bash
pnpm install
pnpm dev
```

Open <http://localhost:4050>. The API listens on port `4051` in development.

The first vertical release supports Codex, Claude, GitHub, Azure Repos, and GitLab. A project may contain one or more local repositories, including repositories hosted by different providers. Devoly detects the provider from each repository's `origin`. Paste tickets on Work, choose an action, agent, model, and effort, then press **Start all**. Implement tasks create branches and PRs/MRs; Investigate and Review tasks run in enforced read-only mode and never publish changes. Model catalogs are cached in SQLite and refreshed daily. Up to four tickets run concurrently, but each ticket uses one agent session across all of its isolated repository worktrees. Every repository changed by an Implement task receives its own PR/MR, followed by one fresh cross-repository review session using the same task selection.

Repository paths are local absolute paths, for example `/Users/you/work/accountitz`. When running natively, Devoly accesses them directly. Docker Compose mounts your home directory at the same absolute path, so you enter the same path in the UI and Codex works on the real local repository through an isolated worktree.

## Production build

```bash
pnpm build
pnpm start
```

The production server exposes the UI and API together at <http://localhost:4050>. To use Docker on macOS, run `pnpm docker:up`; this mounts the repositories, agent credentials, and available provider CLI configuration. Commits use each repository's existing Git `user.name` and `user.email` configuration.

Compose grants `SYS_ADMIN` and relaxes its outer seccomp profile because Codex creates a nested Bubblewrap namespace for every command. Devoly still invokes Codex with `read-only` for Investigate/Review and `workspace-write` for Implement; it does not use Codex's unrestricted execution mode.

Repositories under your home directory work without configuration. If repositories live elsewhere, set their common root before starting Compose while preserving the real absolute path:

```bash
DEVOLY_REPOSITORIES_ROOT=/Volumes/Code pnpm docker:up
```

Devoly executes Git and the selected coding agent inside that mounted local directory. Commits, branches, pushes, and PRs/MRs therefore operate on your real repository and its configured `origin`.

## Requirements

- Node.js 22 or newer
- Git
- Codex CLI or Claude Code CLI, authenticated locally
- The CLI for each repository provider, authenticated locally: `gh` for GitHub, `az` with the `azure-devops` extension for Azure Repos, or `glab` for GitLab

Devoly creates grouped task workspaces under `~/.devoly/tasks` and never edits the primary repository checkouts.

Authenticate the agent CLI before selecting it. Use `codex login` for Codex or `claude auth login` for Claude. For Dockerized Claude, expose either `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` to `pnpm docker:up` when the host login is stored only in the macOS keychain.

For Docker, GitHub credentials are forwarded through `GH_TOKEN` when the host `gh` session is available. Azure and GitLab CLI configuration directories are mounted. Azure HTTPS Git uses `AZURE_DEVOPS_EXT_PAT` when supplied, otherwise it obtains a short-lived Azure DevOps token from the mounted `az` login. For self-hosted GitLab, either authenticate the mounted CLI with `docker compose exec devoly glab auth login --hostname git.example.com`, or start with `GITLAB_HOST=git.example.com GITLAB_TOKEN=... pnpm docker:up`. SSH configuration is mounted read-only. The image includes `gh`, the current Microsoft-packaged `az`, the Azure DevOps extension, and `glab`.

## License

Devoly is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). Personal and other non-commercial use is permitted subject to the license. Commercial use is not permitted under the non-commercial license.

Organizations or individuals wishing to use Devoly commercially must obtain a separate written commercial license from MicroCache d.o.o. Contact [support@microcache.io](mailto:support@microcache.io); see [COMMERCIAL_LICENSE.md](COMMERCIAL_LICENSE.md) for details.

Licensor and copyright holder: MicroCache d.o.o.
