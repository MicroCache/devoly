import type { Task } from "@devoly/shared";
import { StatusBadge } from "./StatusBadge";

export function TaskRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const ticket = task.description.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0];
  return (
    <button className="task-row" onClick={onOpen} type="button">
      <div className="task-identity">
        <strong>{ticket ?? task.title.slice(0, 18)}</strong>
        <span>{task.projectName}</span>
      </div>
      <div className="task-title">{task.title}</div>
      <div className="task-agent">{task.agent === "codex" ? "Codex" : "Claude"}</div>
      <StatusBadge status={task.status} />
    </button>
  );
}
