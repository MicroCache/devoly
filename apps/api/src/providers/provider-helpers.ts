import type { Task } from "@devoly/shared";

export function pullRequestTitle(task: Task): string {
  const key = task.description.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0]
    ?? task.title.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0];
  return key ? `${key} ${task.title.replace(key, "").trim()}`.trim() : task.title;
}

export function pullRequestBody(task: Task): string {
  return [
    "## Summary",
    task.title,
    "",
    "## Validation",
    `Implemented and tested by ${task.agent === "codex" ? "Codex" : "Claude"}. A fresh review session will update this branch if needed.`,
  ].join("\n");
}

export function firstHttpUrl(output: string): string | undefined {
  return output.match(/https?:\/\/[^\s"']+/)?.[0];
}
