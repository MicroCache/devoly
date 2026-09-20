import { useQuery } from "@tanstack/react-query";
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
import type { AgentPhase } from "@devoly/shared";
import { api } from "../api";
import { StatusBadge } from "./StatusBadge";

export function TaskDrawer({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
  const { data: task, isLoading } = useQuery({
    queryKey: ["task", taskId],
    queryFn: () => api.task(taskId!),
    enabled: Boolean(taskId),
  });

  const sessionOutput = (phase: AgentPhase) => task?.logs
    .filter((log) => log.phase === phase)
    .map((log) => log.message)
    .join("") ?? "Session has not started.";

  return (
    <Drawer anchor="right" open={Boolean(taskId)} onClose={onClose} PaperProps={{ sx: { width: { xs: "100%", sm: 620 } } }}>
      {isLoading || !task ? <Box className="drawer-loading"><CircularProgress size={24} /></Box> : (
        <Box className="task-detail">
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
            <div>
              <Typography variant="h5">{task.title}</Typography>
              <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                {task.projectName} · {task.agent === "codex" ? "Codex" : "Claude"}
              </Typography>
            </div>
            <Button color="inherit" onClick={onClose}>Close</Button>
          </Stack>

          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 2 }}>
            <StatusBadge status={task.status} />
            {task.pullRequestUrl && <Button href={task.pullRequestUrl} target="_blank" rel="noreferrer" variant="outlined">Open PR</Button>}
          </Stack>

          {task.error && <Box className="attention-message">{task.error}</Box>}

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
          {(["implementation", "review"] as const).map((phase) => (
            <Accordion key={phase} disableGutters>
              <AccordionSummary expandIcon={<span>⌄</span>}>
                <span className="session-title">{phase === "implementation" ? "Implementation" : "Independent review"}</span>
                <span className="session-state">{task.executions.find((item) => item.phase === phase)?.status ?? "waiting"}</span>
              </AccordionSummary>
              <AccordionDetails>
                <pre className="terminal-output">{sessionOutput(phase)}</pre>
              </AccordionDetails>
            </Accordion>
          ))}
        </Box>
      )}
    </Drawer>
  );
}
