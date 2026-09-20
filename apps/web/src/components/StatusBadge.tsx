import type { TaskStatus } from "@devoly/shared";

const labels: Record<TaskStatus, string> = {
  queued: "Queued",
  preparing: "Preparing",
  implementing: "Implementing",
  investigating: "Investigating",
  creating_pr: "Creating PR",
  reviewing: "Reviewing",
  ready: "Ready",
  needs_attention: "Needs attention",
  failed: "Failed",
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  return <span className={`status status-${status}`}>{labels[status]}</span>;
}
