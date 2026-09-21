import type { AgentId, AgentModelCatalog, CreateProjectInput, CreateTaskInput, CreateTasksInput, Project, RunsPage, Task, TaskDetails, UpdateProjectInput, UpdateTaskInput } from "@devoly/shared";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body === undefined ? init?.headers : { "Content-Type": "application/json", ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: response.statusText }));
    throw new Error(body.message ?? "Request failed");
  }
  return response.json() as Promise<T>;
}

export const api = {
  projects: () => request<Project[]>("/projects"),
  createProject: (input: CreateProjectInput) => request<Project>("/projects", { method: "POST", body: JSON.stringify(input) }),
  updateProject: (id: string, input: UpdateProjectInput) => request<Project>(`/projects/${id}`, { method: "PUT", body: JSON.stringify(input) }),
  deleteProject: (id: string) => request<{ deleted: true }>(`/projects/${id}`, { method: "DELETE" }),
  tasks: () => request<Task[]>("/tasks"),
  runs: (cursor?: string | null) => request<RunsPage>(`/runs?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  agentModels: () => request<Record<AgentId, AgentModelCatalog>>("/agents/models"),
  task: (id: string) => request<TaskDetails>(`/tasks/${id}`),
  createTask: (input: CreateTaskInput) => request<Task>("/tasks", { method: "POST", body: JSON.stringify(input) }),
  createTasks: (input: CreateTasksInput) => request<Task[]>("/tasks/batch", { method: "POST", body: JSON.stringify(input) }),
  updateTask: (id: string, input: UpdateTaskInput) => request<Task>(`/tasks/${id}`, { method: "PUT", body: JSON.stringify(input) }),
  deleteTask: (id: string) => request<{ deleted: true }>(`/tasks/${id}`, { method: "DELETE" }),
  restartTask: (id: string) => request<Task>(`/tasks/${id}/restart`, { method: "POST" }),
  convertToImplementation: (id: string) => request<Task>(`/tasks/${id}/convert-to-implementation`, { method: "POST" }),
  startAll: () => request<{ queued: number; running: number }>("/tasks/start-all", { method: "POST" }),
};
