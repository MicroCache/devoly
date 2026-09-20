import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { AgentId, Project, UpdateProjectInput } from "@devoly/shared";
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

type RepositoryInput = UpdateProjectInput["repositories"][number];

const emptyRepository = (): RepositoryInput => ({ name: "", repositoryPath: "", baseBranch: "develop" });
const providerNames = { github: "GitHub", azure: "Azure Repos", gitlab: "GitLab" } as const;

interface ProjectDialogProps {
  project?: Project;
  onClose(): void;
}

export function ProjectDialog({ project, onClose }: ProjectDialogProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(project?.name ?? "");
  const [defaultAgent, setDefaultAgent] = useState<AgentId>(project?.defaultAgent ?? "codex");
  const [repositories, setRepositories] = useState<RepositoryInput[]>(
    project?.repositories.map((repository) => ({ ...repository })) ?? [emptyRepository()],
  );

  const save = useMutation({
    mutationFn: () => {
      const input: UpdateProjectInput = { name, defaultAgent, repositories };
      return project ? api.updateProject(project.id, input) : api.createProject(input);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
      onClose();
    },
  });

  const updateRepository = (index: number, values: Partial<RepositoryInput>) => {
    setRepositories((current) => current.map((repository, itemIndex) => (
      itemIndex === index ? { ...repository, ...values } : repository
    )));
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <form onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <DialogTitle>{project ? "Project details" : "Add project"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {save.error && <Alert severity="error">{save.error.message}</Alert>}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField sx={{ flex: 1 }} label="Project name" value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
              <FormControl size="small" sx={{ minWidth: 180 }}>
                <InputLabel>Default agent</InputLabel>
                <Select value={defaultAgent} label="Default agent" onChange={(event) => setDefaultAgent(event.target.value as AgentId)}>
                  <MenuItem value="codex">Codex</MenuItem>
                  <MenuItem value="claude">Claude</MenuItem>
                </Select>
              </FormControl>
            </Stack>

            <div className="repository-editor-heading">
              <Typography variant="h6">Repositories</Typography>
              <Button type="button" onClick={() => setRepositories((current) => [...current, emptyRepository()])}>+ Add repository</Button>
            </div>
            <Typography variant="body2" color="text.secondary">
              GitHub, Azure Repos, or GitLab is detected from each repository's origin.
            </Typography>
            {repositories.map((repository, index) => (
              <div className="repository-editor" key={repository.id ?? `new-${index}`}>
                <TextField
                  label="Name"
                  placeholder={index === 0 ? "Backend" : "Frontend"}
                  value={repository.name}
                  onChange={(event) => updateRepository(index, { name: event.target.value })}
                  helperText={repository.provider ? providerNames[repository.provider] : undefined}
                  required
                />
                <TextField
                  label="Absolute local path"
                  placeholder="/Users/you/work/project"
                  value={repository.repositoryPath}
                  onChange={(event) => updateRepository(index, { repositoryPath: event.target.value })}
                  required
                />
                <TextField
                  label="Target branch"
                  value={repository.baseBranch}
                  onChange={(event) => updateRepository(index, { baseBranch: event.target.value })}
                  required
                />
                <Button
                  type="button"
                  color="inherit"
                  disabled={repositories.length === 1}
                  onClick={() => setRepositories((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                >Remove</Button>
              </div>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button type="button" color="inherit" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={save.isPending}>{project ? "Save changes" : "Add project"}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
