import type { CreateProjectInput, CreateTaskInput, Project, Task, TaskDetails, UpdateProjectInput } from "@devoly/shared";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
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
  tasks: () => request<Task[]>("/tasks"),
  task: (id: string) => request<TaskDetails>(`/tasks/${id}`),
  createTask: (input: CreateTaskInput) => request<Task>("/tasks", { method: "POST", body: JSON.stringify(input) }),
  startAll: () => request<{ queued: number; running: number }>("/tasks/start-all", { method: "POST" }),
};
