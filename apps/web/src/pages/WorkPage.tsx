import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, CircularProgress, Stack, Typography } from "@mui/material";
import type { Task, TaskStatus } from "@devoly/shared";
import { api } from "../api";
import { AddTaskDialog } from "../components/AddTaskDialog";
import { TaskDrawer } from "../components/TaskDrawer";
import { TaskRow } from "../components/TaskRow";

const groups: Array<{ title: string; statuses: TaskStatus[] }> = [
  { title: "Needs you", statuses: ["needs_attention", "failed"] },
  { title: "Running", statuses: ["preparing", "implementing", "investigating", "creating_pr", "reviewing"] },
  { title: "Ready", statuses: ["ready"] },
  { title: "Queued", statuses: ["queued"] },
];

export function WorkPage() {
  const queryClient = useQueryClient();
  const { data: tasks = [], isLoading, error } = useQuery({ queryKey: ["tasks"], queryFn: api.tasks });
  const [addOpen, setAddOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const queuedCount = tasks.filter((task) => task.status === "queued" && task.startedAt === null).length;
  const start = useMutation({
    mutationFn: api.startAll,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
  const remove = useMutation({
    mutationFn: api.deleteTask,
    onSuccess: async (_, taskId) => {
      queryClient.removeQueries({ queryKey: ["task", taskId] });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      if (selectedTask === taskId) setSelectedTask(null);
    },
  });
  const grouped = useMemo(() => groups.map((group) => ({
    ...group,
    tasks: tasks.filter((task) => group.statuses.includes(task.status)),
  })), [tasks]);

  return (
    <main className="page">
      <div className="page-heading">
        <div>
          <Typography variant="h5">Work</Typography>
          <Typography color="text.secondary">{tasks.length} task{tasks.length === 1 ? "" : "s"}</Typography>
        </div>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => setAddOpen(true)}>+ Add tasks</Button>
          <Button variant="contained" onClick={() => start.mutate()} disabled={queuedCount === 0 || start.isPending}>
            Start all {queuedCount > 0 ? `(${queuedCount})` : ""}
          </Button>
        </Stack>
      </div>

      {error && <Alert severity="error">{error.message}</Alert>}
      {start.error && <Alert severity="error">{start.error.message}</Alert>}
      {remove.error && <Alert severity="error">{remove.error.message}</Alert>}
      {isLoading && <div className="center"><CircularProgress size={24} /></div>}
      {!isLoading && tasks.length === 0 && (
        <div className="empty-state">
          <Typography>No tasks queued.</Typography>
          <Button onClick={() => setAddOpen(true)}>Add tasks</Button>
        </div>
      )}
      {grouped.map((group) => group.tasks.length > 0 && (
        <section className="task-group" key={group.title}>
          <div className="group-title"><span>{group.title}</span><span>{group.tasks.length}</span></div>
          <div className="task-list">
            {group.tasks.map((task: Task) => (
              <TaskRow
                key={task.id}
                task={task}
                deleting={remove.isPending && remove.variables === task.id}
                onOpen={() => setSelectedTask(task.id)}
                onDelete={task.status === "queued" && task.startedAt === null ? () => remove.mutate(task.id) : undefined}
              />
            ))}
          </div>
        </section>
      ))}

      <AddTaskDialog open={addOpen} onClose={() => setAddOpen(false)} />
      <TaskDrawer taskId={selectedTask} onClose={() => setSelectedTask(null)} />
    </main>
  );
}
