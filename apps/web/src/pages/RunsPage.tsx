import { useQuery } from "@tanstack/react-query";
import { Typography } from "@mui/material";
import { api } from "../api";
import { StatusBadge } from "../components/StatusBadge";

export function RunsPage() {
  const { data: tasks = [] } = useQuery({ queryKey: ["tasks"], queryFn: api.tasks });
  const runs = tasks.filter((task) => task.status !== "queued");
  return (
    <main className="page">
      <div className="page-heading"><div><Typography variant="h5">Runs</Typography><Typography color="text.secondary">Execution history</Typography></div></div>
      <div className="runs-table">
        <div className="runs-head"><span>Task</span><span>Project</span><span>Result</span><span>PR</span><span>Date</span></div>
        {runs.map((task) => (
          <div className="runs-row" key={task.id}>
            <strong>{task.title}</strong>
            <span>{task.projectName}</span>
            <StatusBadge status={task.status} />
            <span>{task.pullRequestUrl ? <a href={task.pullRequestUrl} target="_blank" rel="noreferrer">Open PR</a> : "—"}</span>
            <span>{new Date(task.updatedAt).toLocaleDateString()}</span>
          </div>
        ))}
      </div>
    </main>
  );
}
