import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import type { AgentId } from "@devoly/shared";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function AddTaskDialog({ open, onClose }: Props) {
  const queryClient = useQueryClient();
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const [projectId, setProjectId] = useState("");
  const [description, setDescription] = useState("");
  const [agent, setAgent] = useState<AgentId>("codex");

  useEffect(() => {
    if (!projectId && projects[0]) setProjectId(projects[0].id);
  }, [projectId, projects]);

  useEffect(() => {
    const project = projects.find((item) => item.id === projectId);
    if (project) setAgent(project.defaultAgent);
  }, [projectId, projects]);

  const create = useMutation({
    mutationFn: api.createTask,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      setDescription("");
      onClose();
    },
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={(event) => {
        event.preventDefault();
        create.mutate({ projectId, description, agent });
      }}>
        <DialogTitle>Add task</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {projects.length === 0 && <Alert severity="info">Add a project before creating a task.</Alert>}
            {create.error && <Alert severity="error">{create.error.message}</Alert>}
            <FormControl size="small" required>
              <InputLabel>Project</InputLabel>
              <Select value={projectId} label="Project" onChange={(event) => setProjectId(event.target.value)}>
                {projects.map((project) => <MenuItem key={project.id} value={project.id}>{project.name}</MenuItem>)}
              </Select>
            </FormControl>
            <TextField
              label="Ticket description"
              placeholder="Paste the complete Jira ticket here"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              multiline
              minRows={8}
              required
              autoFocus={projects.length > 0}
            />
            <FormControl size="small" required>
              <InputLabel>Agent</InputLabel>
              <Select value={agent} label="Agent" onChange={(event) => setAgent(event.target.value as AgentId)}>
                <MenuItem value="codex">Codex</MenuItem>
                <MenuItem value="claude">Claude</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} color="inherit">Cancel</Button>
          <Button type="submit" variant="contained" disabled={!projectId || !description.trim() || create.isPending}>Add task</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
