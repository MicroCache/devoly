import { access, mkdir, realpath, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import type { AgentId, CreateProjectInput, CreateTaskInput, CreateTasksInput, GitProviderId, ReasoningEffort, TaskAction, UpdateProjectInput, UpdateTaskInput } from "@devoly/shared";
import { AppDatabase } from "./db/database.js";
import { EventBus } from "./events.js";
import { TaskScheduler } from "./orchestration/scheduler.js";
import { TaskRunner } from "./orchestration/task-runner.js";
import { requireSuccess, runCommand } from "./processes/command.js";
import { CodexAgentProvider } from "./providers/codex.js";
import { ClaudeAgentProvider } from "./providers/claude.js";
import { GitHubProvider } from "./providers/github.js";
import { AzureReposProvider } from "./providers/azure-repos.js";
import { GitLabProvider } from "./providers/gitlab.js";
import { NativeGitWorkspace } from "./providers/native-git.js";
import { AgentModelCatalogService, MODEL_CATALOG_MAX_AGE_MS } from "./providers/model-catalog.js";
import type { GitProvider } from "./providers/git.js";

const moduleDirectory = dirname(fileURLToPath(import.meta.url));
const dataDirectory = process.env.DEVOLY_DATA_DIR ?? resolve(moduleDirectory, "../../../.devoly-data");
await mkdir(dataDirectory, { recursive: true });

const database = new AppDatabase(resolve(dataDirectory, "devoly.db"));
database.reconcileInterruptedTasks();
const events = new EventBus();
const codex = new CodexAgentProvider();
const claude = new ClaudeAgentProvider();
const github = new GitHubProvider();
const azure = new AzureReposProvider();
const gitlab = new GitLabProvider();
const nativeGit = new NativeGitWorkspace();
const agents = { codex, claude };
const modelCatalogs = new AgentModelCatalogService(database, agents);
modelCatalogs.refreshStaleInBackground();
const modelRefreshTimer = setInterval(() => modelCatalogs.refreshStaleInBackground(), Math.min(MODEL_CATALOG_MAX_AGE_MS, 60 * 60 * 1_000));
modelRefreshTimer.unref();
const gitProviders: Record<GitProviderId, GitProvider> = { github, azure, gitlab };
const runner = new TaskRunner(database, events, agents, nativeGit, gitProviders);
const scheduler = new TaskScheduler(database, runner, Number(process.env.DEVOLY_MAX_PARALLEL ?? 4));

const app = Fastify({ logger: true });
await app.register(cors, { origin: true });

app.get("/api/health", async () => ({ ok: true }));

app.get("/api/system", async () => ({
  codex: await codex.checkAvailability(),
  claude: await claude.checkAvailability(),
  github: await github.checkAuthentication(),
  azure: await azure.checkAuthentication(),
  gitlab: await gitlab.checkAuthentication(),
}));

app.get("/api/agents/models", async () => modelCatalogs.list());

app.post<{ Params: { agent: string } }>("/api/agents/:agent/models/refresh", async (request, reply) => {
  if (!isAgentId(request.params.agent)) return reply.code(404).send({ message: "Agent not found" });
  try {
    return await modelCatalogs.refresh(request.params.agent);
  } catch (error) {
    return reply.code(503).send({ message: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/api/projects", async () => database.listProjects());

app.post<{ Body: CreateProjectInput }>("/api/projects", async (request, reply) => {
  try {
    const input = await normalizeProjectInput(request.body);
    return reply.code(201).send(database.createProject(input));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return reply.code(400).send({ message });
  }
});

app.put<{ Params: { id: string }; Body: UpdateProjectInput }>("/api/projects/:id", async (request, reply) => {
  if (!database.getProject(request.params.id)) return reply.code(404).send({ message: "Project not found" });
  try {
    const input = await normalizeProjectInput(request.body);
    return database.updateProject(request.params.id, input);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return reply.code(400).send({ message });
  }
});

app.delete<{ Params: { id: string } }>("/api/projects/:id", async (request, reply) => {
  if (!database.getProject(request.params.id)) return reply.code(404).send({ message: "Project not found" });
  try {
    database.deleteProject(request.params.id);
    return { deleted: true };
  } catch (error) {
    return reply.code(409).send({ message: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/api/tasks", async () => database.listTasks());

app.get<{ Querystring: { cursor?: string; limit?: string } }>("/api/runs", async (request, reply) => {
  const requestedLimit = request.query.limit === undefined ? 20 : Number(request.query.limit);
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100) {
    return reply.code(400).send({ message: "Run page size must be between 1 and 100" });
  }
  try {
    return database.listRuns(requestedLimit, request.query.cursor);
  } catch (error) {
    return reply.code(400).send({ message: error instanceof Error ? error.message : String(error) });
  }
});

app.get<{ Params: { id: string } }>("/api/tasks/:id", async (request, reply) => {
  const task = database.getTaskDetails(request.params.id);
  return task ?? reply.code(404).send({ message: "Task not found" });
});

app.put<{ Params: { id: string }; Body: UpdateTaskInput }>("/api/tasks/:id", async (request, reply) => {
  const existing = database.getTask(request.params.id);
  if (!existing) return reply.code(404).send({ message: "Task not found" });
  if (existing.status !== "queued" || existing.startedAt !== null) {
    return reply.code(409).send({ message: "Only tasks that have not been started can be edited" });
  }

  const { projectId, description } = request.body ?? {};
  if (!projectId || !description?.trim()) {
    return reply.code(400).send({ message: "Project and ticket description are required" });
  }
  const project = database.getProject(projectId);
  if (!project) return reply.code(400).send({ message: "Project not found" });

  try {
    const input = await normalizeTaskInput(request.body, project.defaultAgent);
    const task = database.updateQueuedTask(request.params.id, input);
    return task ?? reply.code(409).send({ message: "Task already started and can no longer be edited" });
  } catch (error) {
    return reply.code(400).send({ message: error instanceof Error ? error.message : String(error) });
  }
});

app.delete<{ Params: { id: string } }>("/api/tasks/:id", async (request, reply) => {
  const existing = database.getTask(request.params.id);
  if (!existing) return reply.code(404).send({ message: "Task not found" });
  const activeStatuses = ["preparing", "implementing", "investigating", "creating_pr", "reviewing"];
  if (activeStatuses.includes(existing.status) || (existing.status === "queued" && existing.startedAt !== null)) {
    return reply.code(409).send({ message: "Running or scheduled work cannot be deleted" });
  }
  await cleanupTaskWorkspace(existing.id);
  database.deleteTask(request.params.id);
  return { deleted: true };
});

app.post<{ Params: { id: string } }>("/api/tasks/:id/restart", async (request, reply) => {
  const existing = database.getTask(request.params.id);
  if (!existing) return reply.code(404).send({ message: "Task not found" });
  if (existing.status !== "needs_attention" && existing.status !== "failed") {
    return reply.code(409).send({ message: "Only work that needs attention can be restarted" });
  }
  await cleanupTaskWorkspace(existing.id);
  const restarted = database.restartTask(request.params.id);
  if (!restarted || !scheduler.start(restarted.id)) {
    return reply.code(409).send({ message: "Work could not be restarted" });
  }
  return reply.code(201).send(restarted);
});

app.post<{ Params: { id: string } }>("/api/tasks/:id/convert-to-implementation", async (request, reply) => {
  const source = database.getTask(request.params.id);
  if (!source) return reply.code(404).send({ message: "Task not found" });
  if (source.action !== "investigate" || source.status !== "ready") {
    return reply.code(409).send({ message: "Only completed investigations can be converted" });
  }
  return reply.code(201).send(database.createTask({
    projectId: source.projectId,
    title: source.title,
    description: source.description,
    agent: source.agent,
    action: "implement",
    model: source.model,
    reasoningEffort: source.reasoningEffort,
  }));
});

app.post<{ Body: CreateTaskInput }>("/api/tasks", async (request, reply) => {
  const { projectId, description, title } = request.body ?? {};
  if (!projectId || !description?.trim()) {
    return reply.code(400).send({ message: "Project and ticket description are required" });
  }
  const project = database.getProject(projectId);
  if (!project) {
    return reply.code(400).send({ message: "Project not found" });
  }
  try {
    const task = await normalizeTaskInput({ ...request.body, projectId, description, title }, project.defaultAgent);
    return reply.code(201).send(database.createTask(task));
  } catch (error) {
    return reply.code(400).send({ message: error instanceof Error ? error.message : String(error) });
  }
});

app.post<{ Body: CreateTasksInput }>("/api/tasks/batch", async (request, reply) => {
  const inputs = request.body?.tasks;
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return reply.code(400).send({ message: "Add at least one task" });
  }
  if (inputs.length > 50) return reply.code(400).send({ message: "A batch can contain at most 50 tasks" });

  const normalized: CreateTaskInput[] = [];
  for (const [index, input] of inputs.entries()) {
    if (!input.projectId || !input.description?.trim()) {
      return reply.code(400).send({ message: `Task ${index + 1} needs a project and ticket description` });
    }
    const project = database.getProject(input.projectId);
    if (!project) return reply.code(400).send({ message: `Task ${index + 1} project was not found` });
    try {
      normalized.push(await normalizeTaskInput(input, project.defaultAgent));
    } catch (error) {
      return reply.code(400).send({ message: `Task ${index + 1}: ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  return reply.code(201).send(database.createTasks({ tasks: normalized }));
});

app.post("/api/tasks/start-all", async () => scheduler.startAll());

app.get("/api/events", async (request, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*",
  });
  const unsubscribe = events.subscribe(reply);
  const heartbeat = setInterval(() => reply.raw.write(": keepalive\n\n"), 20_000);
  request.raw.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

const webRoot = resolve(moduleDirectory, "../../web/dist");
try {
  await access(webRoot);
  await app.register(fastifyStatic, { root: webRoot });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) return reply.code(404).send({ message: "Not found" });
    return reply.sendFile("index.html");
  });
} catch {
  // Vite serves the UI during development.
}

const port = Number(process.env.PORT ?? (process.env.NODE_ENV === "production" ? 4050 : 4051));
await app.listen({ port, host: process.env.HOST ?? "127.0.0.1" });

function isAgentId(value: unknown): value is AgentId {
  return value === "codex" || value === "claude";
}

const reasoningEfforts = new Set<ReasoningEffort>(["low", "medium", "high", "xhigh", "max", "ultra", "ultracode"]);
const taskActions = new Set<TaskAction>(["implement", "investigate", "review"]);

async function cleanupTaskWorkspace(taskId: string): Promise<void> {
  const task = database.getTaskDetails(taskId);
  if (!task) return;
  const project = database.getProject(task.projectId);
  if (!project) return;

  for (const run of task.repositoryRuns) {
    const repository = project.repositories.find((candidate) => candidate.id === run.projectRepositoryId);
    if (!repository) continue;
    try {
      const removed = await runCommand("git", ["worktree", "remove", "--force", run.worktreePath], {
        cwd: repository.repositoryPath,
      });
      if (removed.exitCode !== 0) {
        app.log.warn({ taskId, repository: repository.name, error: removed.stderr.trim() }, "Could not unregister task worktree");
      }
    } catch (error) {
      app.log.warn({ taskId, repository: repository.name, error }, "Could not unregister task worktree");
    }
  }

  if (task.worktreePath && isManagedTaskWorkspace(task.worktreePath)) {
    try {
      await rm(task.worktreePath, { recursive: true, force: true });
    } catch (error) {
      app.log.warn({ taskId, workspace: task.worktreePath, error }, "Could not remove task workspace");
    }
  }
  for (const repository of project.repositories) {
    try {
      const pruned = await runCommand("git", ["worktree", "prune"], { cwd: repository.repositoryPath });
      if (pruned.exitCode !== 0) {
        app.log.warn({ taskId, repository: repository.name, error: pruned.stderr.trim() }, "Could not prune task worktrees");
      }
    } catch (error) {
      app.log.warn({ taskId, repository: repository.name, error }, "Could not prune task worktrees");
    }
  }
}

function isManagedTaskWorkspace(path: string): boolean {
  const managedRoot = resolve(homedir(), ".devoly", "tasks");
  const candidate = resolve(path);
  const childPath = relative(managedRoot, candidate);
  return childPath !== "" && childPath !== ".." && !childPath.startsWith(`..${sep}`) && !isAbsolute(childPath);
}

async function normalizeTaskInput(input: CreateTaskInput, defaultAgent: AgentId): Promise<CreateTaskInput> {
  const agent = isAgentId(input.agent) ? input.agent : defaultAgent;
  const action = taskActions.has(input.action as TaskAction) ? input.action as TaskAction : "implement";
  const model = typeof input.model === "string" && input.model.trim() ? input.model.trim() : null;
  const reasoningEffort = input.reasoningEffort == null ? null : input.reasoningEffort;
  if (reasoningEffort && !reasoningEfforts.has(reasoningEffort)) throw new Error("Reasoning effort is invalid");

  if (model || reasoningEffort) {
    const catalog = await modelCatalogs.get(agent);
    const selected = model
      ? catalog.models.find((item) => item.id === model)
      : catalog.models.find((item) => item.isDefault);
    if (model && catalog.models.length > 0 && !selected) throw new Error(`${model} is not available for ${agent}`);
    if (reasoningEffort && selected?.supportedEfforts.length && !selected.supportedEfforts.includes(reasoningEffort)) {
      throw new Error(`${reasoningEffort} effort is not supported by ${selected.name}`);
    }
  }

  return {
    projectId: input.projectId,
    title: input.title,
    description: input.description.trim(),
    agent,
    action,
    model,
    reasoningEffort,
  };
}

async function normalizeProjectInput(input: CreateProjectInput | UpdateProjectInput | undefined): Promise<UpdateProjectInput> {
  const { name, repositories, defaultAgent } = input ?? {} as Partial<UpdateProjectInput>;
  if (!name?.trim() || !repositories?.length) {
    throw new Error("Project name and at least one repository are required");
  }
  if (!isAgentId(defaultAgent)) throw new Error("Default agent must be Codex or Claude");

  const normalizedRepositories: UpdateProjectInput["repositories"] = [];
  const paths = new Set<string>();
  for (const repository of repositories) {
    if (!repository.name?.trim() || !repository.repositoryPath?.trim() || !repository.baseBranch?.trim()) {
      throw new Error("Every repository needs a name, local path, and development branch");
    }
    if (repository.baseBranch.startsWith("-") || /\s/.test(repository.baseBranch)) {
      throw new Error(`${repository.name}: development branch is invalid`);
    }
    const normalizedPath = await realpath(repository.repositoryPath.trim());
    if (paths.has(normalizedPath)) throw new Error(`${repository.name}: repository path is already in this project`);
    paths.add(normalizedPath);
    await requireSuccess("git", ["rev-parse", "--show-toplevel"], { cwd: normalizedPath });
    await requireSuccess("git", ["check-ref-format", "--branch", repository.baseBranch.trim()], { cwd: normalizedPath });
    const remote = await requireSuccess("git", ["remote", "get-url", "origin"], { cwd: normalizedPath });
    let provider: GitProvider | undefined;
    for (const candidate of Object.values(gitProviders)) {
      if (await candidate.detect(remote.stdout.trim(), normalizedPath)) {
        provider = candidate;
        break;
      }
    }
    if (!provider) throw new Error(`${repository.name}: origin is not recognized as GitHub, Azure Repos, or GitLab`);
    normalizedRepositories.push({
      id: repository.id,
      name: repository.name.trim(),
      repositoryPath: normalizedPath,
      baseBranch: repository.baseBranch.trim(),
      provider: provider.id,
    });
  }
  return { name: name.trim(), defaultAgent, repositories: normalizedRepositories };
}
