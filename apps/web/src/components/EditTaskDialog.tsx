import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgentId, AgentModel, ReasoningEffort, Task, TaskAction } from "@devoly/shared";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
} from "@mui/material";
import { api } from "../api";

interface Props {
  task: Task;
  open: boolean;
  onClose: () => void;
}

interface Draft {
  projectId: string;
  description: string;
  agent: AgentId;
  action: TaskAction;
  model: string;
  reasoningEffort: ReasoningEffort | "";
}

function taskDraft(task: Task): Draft {
  return {
    projectId: task.projectId,
    description: task.description,
    agent: task.agent,
    action: task.action,
    model: task.model ?? "",
    reasoningEffort: task.reasoningEffort ?? "",
  };
}

export function EditTaskDialog({ task, open, onClose }: Props) {
  const queryClient = useQueryClient();
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const { data: modelCatalogs } = useQuery({
    queryKey: ["agent-models"],
    queryFn: api.agentModels,
    enabled: open,
    staleTime: 24 * 60 * 60 * 1_000,
  });
  const [draft, setDraft] = useState<Draft>(() => taskDraft(task));

  useEffect(() => {
    if (open) setDraft(taskDraft(task));
  }, [open, task]);

  const update = useMutation({
    mutationFn: () => api.updateTask(task.id, {
      projectId: draft.projectId,
      description: draft.description,
      agent: draft.agent,
      action: draft.action,
      model: draft.model || null,
      reasoningEffort: draft.reasoningEffort || null,
    }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(["task", task.id], (current: unknown) => current ? { ...current, ...updated } : current);
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      onClose();
    },
  });

  const models = modelCatalogs?.[draft.agent].models ?? [];
  const selectedModel = draft.model
    ? models.find((model) => model.id === draft.model)
    : models.find((model) => model.isDefault);
  const valid = Boolean(draft.projectId && draft.description.trim());

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <form onSubmit={(event) => { event.preventDefault(); update.mutate(); }}>
        <DialogTitle>Edit queued task</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 0.5 }}>
            {update.error && <Alert severity="error">{update.error.message}</Alert>}
            <div className="task-editor-options">
              <FormControl size="small" required>
                <InputLabel>Project</InputLabel>
                <Select
                  value={draft.projectId}
                  label="Project"
                  onChange={(event) => {
                    const project = projects.find((item) => item.id === event.target.value);
                    setDraft((current) => ({
                      ...current,
                      projectId: event.target.value,
                      agent: project?.defaultAgent ?? current.agent,
                      model: "",
                      reasoningEffort: "",
                    }));
                  }}
                >
                  {projects.map((project) => <MenuItem key={project.id} value={project.id}>{project.name}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" required>
                <InputLabel>Action</InputLabel>
                <Select
                  value={draft.action}
                  label="Action"
                  onChange={(event) => setDraft((current) => ({ ...current, action: event.target.value as TaskAction }))}
                >
                  <MenuItem value="implement">Implement</MenuItem>
                  <MenuItem value="investigate">Investigate</MenuItem>
                  <MenuItem value="review">Review</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small" required>
                <InputLabel>Agent</InputLabel>
                <Select
                  value={draft.agent}
                  label="Agent"
                  onChange={(event) => setDraft((current) => ({
                    ...current,
                    agent: event.target.value as AgentId,
                    model: "",
                    reasoningEffort: "",
                  }))}
                >
                  <MenuItem value="codex">Codex</MenuItem>
                  <MenuItem value="claude">Claude</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Model</InputLabel>
                <Select
                  value={draft.model}
                  label="Model"
                  onChange={(event) => setDraft((current) => ({ ...current, model: event.target.value, reasoningEffort: "" }))}
                >
                  <MenuItem value="">Default</MenuItem>
                  {draft.model && !models.some((model) => model.id === draft.model) && <MenuItem value={draft.model}>{draft.model}</MenuItem>}
                  {models.map((model) => <MenuItem key={model.id} value={model.id}>{model.name}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small">
                <InputLabel>Effort</InputLabel>
                <Select
                  value={draft.reasoningEffort}
                  label="Effort"
                  onChange={(event) => setDraft((current) => ({ ...current, reasoningEffort: event.target.value as ReasoningEffort | "" }))}
                >
                  <MenuItem value="">Default</MenuItem>
                  {effortsFor(selectedModel, draft.reasoningEffort).map((effort) => (
                    <MenuItem key={effort} value={effort}>{formatEffort(effort)}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </div>
            <TextField
              label={draft.action === "review" ? "PR, branch, or review request" : draft.action === "investigate" ? "Investigation request" : "Ticket description"}
              value={draft.description}
              onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
              multiline
              minRows={6}
              required
              autoFocus
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button type="button" color="inherit" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={!valid || update.isPending}>Save</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function effortsFor(model: AgentModel | undefined, current: ReasoningEffort | ""): ReasoningEffort[] {
  const values = model?.supportedEfforts ?? [];
  return current && !values.includes(current) ? [current, ...values] : values;
}

function formatEffort(effort: ReasoningEffort): string {
  return effort === "xhigh" ? "XHigh" : effort === "ultracode" ? "Ultracode" : `${effort[0]!.toUpperCase()}${effort.slice(1)}`;
}
