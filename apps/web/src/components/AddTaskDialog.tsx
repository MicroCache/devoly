import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgentId, Project, ReasoningEffort, TaskAction } from "@devoly/shared";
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
  Typography,
} from "@mui/material";
import { api } from "../api";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface TaskDraft {
  id: string;
  projectId: string;
  description: string;
  agent: AgentId;
  action: TaskAction;
  model: string;
  reasoningEffort: ReasoningEffort | "";
}

function createDraft(project?: Project): TaskDraft {
  return {
    id: crypto.randomUUID(),
    projectId: project?.id ?? "",
    description: "",
    agent: project?.defaultAgent ?? "codex",
    action: "implement",
    model: "",
    reasoningEffort: "",
  };
}

export function AddTaskDialog({ open, onClose }: Props) {
  const queryClient = useQueryClient();
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const { data: modelCatalogs } = useQuery({
    queryKey: ["agent-models"],
    queryFn: api.agentModels,
    enabled: open,
    staleTime: 24 * 60 * 60 * 1_000,
  });
  const [drafts, setDrafts] = useState<TaskDraft[]>(() => [createDraft()]);

  useEffect(() => {
    if (!projects[0]) return;
    setDrafts((current) => current.map((draft) => draft.projectId ? draft : {
      ...draft,
      projectId: projects[0].id,
      agent: projects[0].defaultAgent,
    }));
  }, [projects]);

  const close = () => {
    setDrafts([createDraft(projects[0])]);
    onClose();
  };

  const create = useMutation({
    mutationFn: () => api.createTasks({
      tasks: drafts.map(({ projectId, description, agent, action, model, reasoningEffort }) => ({
        projectId,
        description,
        agent,
        action,
        model: model || null,
        reasoningEffort: reasoningEffort || null,
      })),
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      close();
    },
  });

  const updateDraft = (id: string, values: Partial<TaskDraft>) => {
    setDrafts((current) => current.map((draft) => draft.id === id ? { ...draft, ...values } : draft));
  };

  const changeProject = (draft: TaskDraft, projectId: string) => {
    const project = projects.find((item) => item.id === projectId);
    updateDraft(draft.id, { projectId, agent: project?.defaultAgent ?? draft.agent, model: "", reasoningEffort: "" });
  };

  const addDraft = () => {
    const previous = drafts.at(-1);
    const project = projects.find((item) => item.id === previous?.projectId) ?? projects[0];
    setDrafts((current) => [...current, {
      ...createDraft(project),
      agent: previous?.agent ?? project?.defaultAgent ?? "codex",
      action: previous?.action ?? "implement",
      model: previous?.model ?? "",
      reasoningEffort: previous?.reasoningEffort ?? "",
    }]);
  };

  const valid = projects.length > 0 && drafts.every((draft) => draft.projectId && draft.description.trim());

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="md">
      <form onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
        <DialogTitle>Add tasks</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 0.5 }}>
            {projects.length === 0 && <Alert severity="info">Add a project before creating tasks.</Alert>}
            {create.error && <Alert severity="error">{create.error.message}</Alert>}
            {drafts.map((draft, index) => (
              <div className="task-editor" key={draft.id}>
                <div className="task-editor-heading">
                  <Typography variant="caption" color="text.secondary">Task {index + 1}</Typography>
                  <Button
                    type="button"
                    size="small"
                    color="inherit"
                    disabled={drafts.length === 1}
                    onClick={() => setDrafts((current) => current.filter((item) => item.id !== draft.id))}
                  >Remove</Button>
                </div>
                <div className="task-editor-options">
                  <FormControl size="small" required>
                    <InputLabel>Project</InputLabel>
                    <Select value={draft.projectId} label="Project" onChange={(event) => changeProject(draft, event.target.value)}>
                      {projects.map((project) => <MenuItem key={project.id} value={project.id}>{project.name}</MenuItem>)}
                    </Select>
                  </FormControl>
                  <FormControl size="small" required>
                    <InputLabel>Action</InputLabel>
                    <Select value={draft.action} label="Action" onChange={(event) => updateDraft(draft.id, { action: event.target.value as TaskAction })}>
                      <MenuItem value="implement">Implement</MenuItem>
                      <MenuItem value="investigate">Investigate</MenuItem>
                      <MenuItem value="review">Review</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControl size="small" required>
                    <InputLabel>Agent</InputLabel>
                    <Select value={draft.agent} label="Agent" onChange={(event) => updateDraft(draft.id, {
                      agent: event.target.value as AgentId,
                      model: "",
                      reasoningEffort: "",
                    })}>
                      <MenuItem value="codex">Codex</MenuItem>
                      <MenuItem value="claude">Claude</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControl size="small">
                    <InputLabel>Model</InputLabel>
                    <Select value={draft.model} label="Model" onChange={(event) => updateDraft(draft.id, {
                      model: event.target.value,
                      reasoningEffort: "",
                    })}>
                      <MenuItem value="">Default</MenuItem>
                      {(modelCatalogs?.[draft.agent].models ?? []).map((model) => (
                        <MenuItem key={model.id} value={model.id}>{model.name}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl size="small">
                    <InputLabel>Effort</InputLabel>
                    <Select
                      value={draft.reasoningEffort}
                      label="Effort"
                      onChange={(event) => updateDraft(draft.id, { reasoningEffort: event.target.value as ReasoningEffort | "" })}
                    >
                      <MenuItem value="">Default</MenuItem>
                      {effortsFor(draft, modelCatalogs?.[draft.agent].models ?? []).map((effort) => (
                        <MenuItem key={effort} value={effort}>{formatEffort(effort)}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </div>
                <TextField
                  label={descriptionLabel(draft.action)}
                  placeholder={descriptionPlaceholder(draft.action)}
                  value={draft.description}
                  onChange={(event) => updateDraft(draft.id, { description: event.target.value })}
                  onKeyDown={(event) => {
                    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                      event.preventDefault();
                      addDraft();
                    }
                  }}
                  multiline
                  minRows={4}
                  required
                  autoFocus={index === 0 && projects.length > 0}
                />
              </div>
            ))}
            {projects.length > 0 && <Button type="button" className="add-task-entry" onClick={addDraft}>+ Add another task</Button>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button type="button" onClick={close} color="inherit">Cancel</Button>
          <Button type="submit" variant="contained" disabled={!valid || create.isPending}>
            Add {drafts.length} task{drafts.length === 1 ? "" : "s"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function effortsFor(draft: TaskDraft, models: NonNullable<Awaited<ReturnType<typeof api.agentModels>>>[AgentId]["models"]): ReasoningEffort[] {
  const model = draft.model
    ? models.find((item) => item.id === draft.model)
    : models.find((item) => item.isDefault);
  return model?.supportedEfforts ?? [];
}

function formatEffort(effort: ReasoningEffort): string {
  return effort === "xhigh" ? "XHigh" : effort === "ultracode" ? "Ultracode" : `${effort[0]!.toUpperCase()}${effort.slice(1)}`;
}

function descriptionLabel(action: TaskAction): string {
  return action === "review" ? "PR, branch, or review request" : action === "investigate" ? "Investigation request" : "Ticket description";
}

function descriptionPlaceholder(action: TaskAction): string {
  if (action === "review") return "Paste the PR/MR URL, branch, and review context";
  if (action === "investigate") return "Describe what should be investigated";
  return "Paste the complete Jira ticket here";
}
