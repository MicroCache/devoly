import type { Task } from "@devoly/shared";
import { IconButton, SvgIcon } from "@mui/material";
import { StatusBadge } from "./StatusBadge";
import { TrashIconButton } from "./TrashIconButton";

interface TaskRowProps {
  task: Task;
  deleting?: boolean;
  restarting?: boolean;
  onOpen(): void;
  onDelete?(): void;
  onRestart?(): void;
}

export function TaskRow({ task, deleting, restarting, onOpen, onDelete, onRestart }: TaskRowProps) {
  const ticket = task.description.match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0];
  return (
    <div className="task-row">
      <button className="task-row-main" onClick={onOpen} type="button">
        <div className="task-identity">
          <strong>{ticket ?? task.title.slice(0, 18)}</strong>
          <span>{task.projectName}</span>
        </div>
        <div className="task-title">{task.title}</div>
        <div className="task-agent">
          <span>{formatAction(task.action)}</span>
          <small>{[task.agent === "codex" ? "Codex" : "Claude", task.model, task.reasoningEffort].filter(Boolean).join(" · ")}</small>
        </div>
        <StatusBadge status={task.status} />
      </button>
      {(onRestart || onDelete) && (
        <div className="task-row-actions">
          {onRestart && (
            <IconButton
              aria-label={`Restart ${task.title}`}
              title={`Restart ${task.title}`}
              className="restart-icon-button"
              disabled={restarting}
              size="small"
              onClick={onRestart}
            >
              <SvgIcon fontSize="small" viewBox="0 0 24 24">
                <path d="M17.65 6.35A7.95 7.95 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8S7.58 20 12 20c3.73 0 6.84-2.55 7.73-6h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35Z" />
              </SvgIcon>
            </IconButton>
          )}
          {onDelete && <TrashIconButton label={`Delete ${task.title}`} disabled={deleting} onClick={onDelete} />}
        </div>
      )}
    </div>
  );
}

function formatAction(action: Task["action"]): string {
  return action === "investigate" ? "Investigate" : action === "review" ? "Review" : "Implement";
}
