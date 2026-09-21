import { useInfiniteQuery } from "@tanstack/react-query";
import { Alert, Button, CircularProgress, Typography } from "@mui/material";
import { api } from "../api";
import { StatusBadge } from "../components/StatusBadge";

export function RunsPage() {
  const query = useInfiniteQuery({
    queryKey: ["runs"],
    queryFn: ({ pageParam }) => api.runs(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const runs = query.data?.pages.flatMap((page) => page.runs) ?? [];
  return (
    <main className="page">
      <div className="page-heading"><div><Typography variant="h5">Runs</Typography><Typography color="text.secondary">Execution history</Typography></div></div>
      {query.error && <Alert severity="error">{query.error.message}</Alert>}
      {query.isLoading && <div className="center"><CircularProgress size={24} /></div>}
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
      {!query.isLoading && runs.length === 0 && <div className="empty-state"><Typography>No runs yet.</Typography></div>}
      {query.hasNextPage && (
        <div className="load-more">
          <Button variant="outlined" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
            {query.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </main>
  );
}
