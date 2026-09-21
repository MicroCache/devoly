import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@devoly/shared";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { api } from "../api";
import { ProjectDialog } from "../components/ProjectDialog";
import { TrashIconButton } from "../components/TrashIconButton";

const providerNames = { github: "GitHub", azure: "Azure Repos", gitlab: "GitLab" } as const;

export function ProjectsPage() {
  const queryClient = useQueryClient();
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const [dialogProject, setDialogProject] = useState<Project | "new" | null>(null);
  const [deleteProject, setDeleteProject] = useState<Project | null>(null);
  const remove = useMutation({
    mutationFn: api.deleteProject,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["runs"] }),
      ]);
      setDeleteProject(null);
    },
  });

  return (
    <main className="page">
      <div className="page-heading">
        <div><Typography variant="h5">Projects</Typography><Typography color="text.secondary">Products and local repositories</Typography></div>
        <Button variant="contained" onClick={() => setDialogProject("new")}>+ Add project</Button>
      </div>
      <div className="project-list">
        {projects.map((project) => (
          <div className="project-row-shell" key={project.id}>
            <button
              type="button"
              className="project-row"
              onClick={() => setDialogProject(project)}
              aria-label={`Open ${project.name}`}
            >
              <div>
                <strong>{project.name}</strong>
                <span>{project.repositories.map((repository) => `${repository.name} (${providerNames[repository.provider]})`).join(" · ")}</span>
              </div>
              <span>{project.repositories.length} repositor{project.repositories.length === 1 ? "y" : "ies"}</span>
              <span>{project.defaultAgent === "codex" ? "Codex" : "Claude"}</span>
            </button>
            <TrashIconButton label={`Delete ${project.name}`} onClick={() => { remove.reset(); setDeleteProject(project); }} />
          </div>
        ))}
        {projects.length === 0 && <div className="empty-state"><Typography>No projects configured.</Typography></div>}
      </div>

      {dialogProject && (
        <ProjectDialog
          project={dialogProject === "new" ? undefined : dialogProject}
          onClose={() => setDialogProject(null)}
        />
      )}
      <Dialog open={Boolean(deleteProject)} onClose={() => !remove.isPending && setDeleteProject(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete {deleteProject?.name}?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">
            This removes the project and its task and run history from Devoly. Local repositories, branches, and pull requests are not deleted.
          </Typography>
          {remove.error && <Alert severity="error" sx={{ mt: 2 }}>{remove.error.message}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button color="inherit" disabled={remove.isPending} onClick={() => setDeleteProject(null)}>Cancel</Button>
          <Button color="error" variant="contained" disabled={remove.isPending || !deleteProject} onClick={() => deleteProject && remove.mutate(deleteProject.id)}>
            Delete project
          </Button>
        </DialogActions>
      </Dialog>
    </main>
  );
}
