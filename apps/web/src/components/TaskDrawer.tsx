import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  CircularProgress,
  Drawer,
  Stack,
  Typography,
} from "@mui/material";
import type { AgentPhase, Task } from "@devoly/shared";
import { api } from "../api";
import { StatusBadge } from "./StatusBadge";
import { EditTaskDialog } from "./EditTaskDialog";
import { LiveSession } from "./LiveSession";

export function TaskDrawer({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [expandedPhase, setExpandedPhase] = useState<AgentPhase | null>(null);
  const { data: task, isLoading } = useQuery({
    queryKey: ["task", taskId],
    queryFn: () => api.task(taskId!),
    enabled: Boolean(taskId),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteTask(taskId!),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ["task", taskId] });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      onClose();
    },
  });
  const convert = useMutation({
    mutationFn: () => api.convertToImplementation(taskId!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      onClose();
    },
  });
  const restart = useMutation({
    mutationFn: () => api.restartTask(taskId!),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ["task", taskId] });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      onClose();
    },
  });
  const visiblePhases = task ? phasesFor(task.action) : [];
  const runningPhase = task?.executions.find((execution) => execution.status === "running" && visiblePhases.includes(execution.phase))?.phase;

  useEffect(() => {
    if (!task) return;
    if (runningPhase) setExpandedPhase(runningPhase);
    else if (visiblePhases.length === 1) setExpandedPhase(visiblePhases[0]!);
  }, [task?.id, task?.action, runningPhase]);

  return (
    <Drawer anchor="right" open={Boolean(taskId)} onClose={onClose} PaperProps={{ sx: { width: { xs: "100%", sm: 620 } } }}>
      {isLoading || !task ? <Box className="drawer-loading"><CircularProgress size={24} /></Box> : (
        <Box className="task-detail">
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
            <div>
              <Typography variant="h5">{task.title}</Typography>
              <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                {task.projectName} · {formatAction(task.action)} · {task.agent === "codex" ? "Codex" : "Claude"}
                {task.model ? ` · ${task.model}` : " · Default model"}
                {task.reasoningEffort ? ` · ${task.reasoningEffort}` : ""}
              </Typography>
            </div>
            <Stack direction="row" spacing={0.5}>
              {task.status === "queued" && task.startedAt === null && <Button color="inherit" onClick={() => setEditOpen(true)}>Edit</Button>}
              {(task.status === "needs_attention" || task.status === "failed") && <Button onClick={() => restart.mutate()} disabled={restart.isPending}>Restart</Button>}
              {canDelete(task) && <Button color="error" onClick={() => remove.mutate()} disabled={remove.isPending}>Delete</Button>}
              <Button color="inherit" onClick={onClose}>Close</Button>
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 2 }}>
            <StatusBadge status={task.status} />
            {task.pullRequestUrl && <Button href={task.pullRequestUrl} target="_blank" rel="noreferrer" variant="outlined">Open PR</Button>}
            {task.action === "investigate" && task.status === "ready" && (
              <Button variant="contained" onClick={() => convert.mutate()} disabled={convert.isPending}>Convert to Implementation</Button>
            )}
          </Stack>

          {(task.error || remove.error || restart.error || convert.error) && (
            <Box className="attention-message">{remove.error?.message ?? restart.error?.message ?? convert.error?.message ?? task.error}</Box>
          )}

          <dl className="detail-grid">
            <dt>Workspace</dt><dd>{task.worktreePath ?? "Not created"}</dd>
          </dl>

          {task.repositoryRuns.length > 0 && (
            <>
              <Typography variant="h6" sx={{ mb: 1 }}>Repositories</Typography>
              <div className="repository-results">
                {task.repositoryRuns.map((repository) => (
                  <div className="repository-result" key={repository.id}>
                    <div><strong>{repository.repositoryName}</strong><span>{repository.branch}</span></div>
                    {repository.pullRequestUrl
                      ? <Button href={repository.pullRequestUrl} target="_blank" rel="noreferrer" variant="outlined">Open PR</Button>
                      : <span className="unchanged">{repository.changed ? "Changed" : "No changes"}</span>}
                  </div>
                ))}
              </div>
            </>
          )}

          <Typography variant="h6" sx={{ mb: 1 }}>Activity</Typography>
          <div className="activity-list">
            {task.logs.filter((log) => log.phase === "system").map((log) => (
              <div key={log.id} className="activity-item">
                <span>{new Date(log.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                <p>{log.message}</p>
              </div>
            ))}
            {!task.logs.some((log) => log.phase === "system") && <Typography color="text.secondary">Waiting to start.</Typography>}
          </div>

          <Typography variant="h6" sx={{ mt: 3, mb: 1 }}>Sessions</Typography>
          {visiblePhases.map((phase) => (
            <Accordion
              key={phase}
              disableGutters
              expanded={expandedPhase === phase}
              onChange={(_, expanded) => setExpandedPhase(expanded ? phase : null)}
            >
              <AccordionSummary expandIcon={<span>⌄</span>}>
                <span className="session-title">{phaseLabel(phase, task.action)}</span>
                <span className="session-state">{task.executions.find((item) => item.phase === phase)?.status ?? "waiting"}</span>
              </AccordionSummary>
              <AccordionDetails>
                <LiveSession
                  phase={phase}
                  execution={task.executions.filter((item) => item.phase === phase).at(-1)}
                  logs={task.logs}
                />
              </AccordionDetails>
            </Accordion>
          ))}
          <EditTaskDialog task={task} open={editOpen} onClose={() => setEditOpen(false)} />
        </Box>
      )}
    </Drawer>
  );
}

function canDelete(task: Task): boolean {
  const running = ["preparing", "implementing", "investigating", "creating_pr", "reviewing"].includes(task.status);
  return !running && !(task.status === "queued" && task.startedAt !== null);
}

function phasesFor(action: Task["action"]): AgentPhase[] {
  return action === "investigate" ? ["investigation"] : action === "review" ? ["review"] : ["implementation", "review"];
}

function phaseLabel(phase: AgentPhase, action: Task["action"]): string {
  if (phase === "implementation") return "Implementation";
  if (phase === "investigation") return "Investigation";
  return action === "review" ? "Review" : "Independent review";
}

function formatAction(action: Task["action"]): string {
  return action === "investigate" ? "Investigate" : action === "review" ? "Review" : "Implement";
}
