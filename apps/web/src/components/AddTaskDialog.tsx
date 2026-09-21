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

interface ModelPreference {
  model: string;
  reasoningEffort: ReasoningEffort | "";
}

const preferenceKey = "devoly.task-model-preferences.v1";
const reasoningEfforts = new Set<ReasoningEffort>(["low", "medium", "high", "xhigh", "max", "ultra", "ultracode"]);

function createDraft(project?: Project): TaskDraft {
  const agent = project?.defaultAgent ?? "codex";
  return {
    id: crypto.randomUUID(),
    projectId: project?.id ?? "",
    description: "",
    agent,
    action: "implement",
    ...loadPreference(agent),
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
    setDrafts((current) => current.map((draft) => {
      if (draft.projectId) return draft;
      const agent = projects[0].defaultAgent;
      return { ...draft, projectId: projects[0].id, agent, ...loadPreference(agent) };
    }));
  }, [projects]);

  useEffect(() => {
    if (!modelCatalogs) return;
    setDrafts((current) => current.map((draft) => sanitizePreference(draft, modelCatalogs[draft.agent].models)));
  }, [modelCatalogs]);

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
    const agent = project?.defaultAgent ?? draft.agent;
    updateDraft(draft.id, { projectId, agent, ...loadPreference(agent) });
  };

  const changeAgent = (draft: TaskDraft, agent: AgentId) => {
    updateDraft(draft.id, { agent, ...loadPreference(agent) });
  };

  const changeModel = (draft: TaskDraft, model: string) => {
    const preference = { model, reasoningEffort: "" as const };
    savePreference(draft.agent, preference);
    updateDraft(draft.id, preference);
  };

  const changeEffort = (draft: TaskDraft, reasoningEffort: ReasoningEffort | "") => {
    savePreference(draft.agent, { model: draft.model, reasoningEffort });
    updateDraft(draft.id, { reasoningEffort });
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
                    <Select value={draft.agent} label="Agent" onChange={(event) => changeAgent(draft, event.target.value as AgentId)}>
                      <MenuItem value="codex">Codex</MenuItem>
                      <MenuItem value="claude">Claude</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControl size="small">
                    <InputLabel>Model</InputLabel>
                    <Select value={draft.model} label="Model" onChange={(event) => changeModel(draft, event.target.value)}>
                      <MenuItem value="">Default</MenuItem>
                      {draft.model && !(modelCatalogs?.[draft.agent].models ?? []).some((model) => model.id === draft.model) && (
                        <MenuItem value={draft.model}>{draft.model}</MenuItem>
                      )}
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
                      onChange={(event) => changeEffort(draft, event.target.value as ReasoningEffort | "")}
                    >
                      <MenuItem value="">Default</MenuItem>
                      {draft.reasoningEffort && !effortsFor(draft, modelCatalogs?.[draft.agent].models ?? []).includes(draft.reasoningEffort) && (
                        <MenuItem value={draft.reasoningEffort}>{formatEffort(draft.reasoningEffort)}</MenuItem>
                      )}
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

function loadPreferences(): Partial<Record<AgentId, ModelPreference>> {
  try {
    const parsed = JSON.parse(localStorage.getItem(preferenceKey) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries((["codex", "claude"] as const).flatMap((agent) => {
      const value = parsed[agent];
      if (!value || typeof value !== "object") return [];
      const model = "model" in value && typeof value.model === "string" ? value.model : "";
      const effort = "reasoningEffort" in value && typeof value.reasoningEffort === "string" && reasoningEfforts.has(value.reasoningEffort as ReasoningEffort)
        ? value.reasoningEffort as ReasoningEffort
        : "";
      return [[agent, { model, reasoningEffort: effort }]];
    }));
  } catch {
    return {};
  }
}

function loadPreference(agent: AgentId): ModelPreference {
  return loadPreferences()[agent] ?? { model: "", reasoningEffort: "" };
}

function savePreference(agent: AgentId, preference: ModelPreference): void {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({ ...loadPreferences(), [agent]: preference }));
  } catch {
    // Browser storage can be unavailable; the current dialog still keeps the selection.
  }
}

function sanitizePreference(draft: TaskDraft, models: NonNullable<Awaited<ReturnType<typeof api.agentModels>>>[AgentId]["models"]): TaskDraft {
  if (models.length === 0) return draft;
  const selectedModel = draft.model ? models.find((model) => model.id === draft.model) : models.find((model) => model.isDefault);
  if (draft.model && !selectedModel) return { ...draft, model: "", reasoningEffort: "" };
  if (draft.reasoningEffort && !selectedModel?.supportedEfforts.includes(draft.reasoningEffort)) {
    return { ...draft, reasoningEffort: "" };
  }
  return draft;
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
