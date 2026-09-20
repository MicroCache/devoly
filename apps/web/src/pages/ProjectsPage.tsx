import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Project } from "@devoly/shared";
import { Button, Typography } from "@mui/material";
import { api } from "../api";
import { ProjectDialog } from "../components/ProjectDialog";

const providerNames = { github: "GitHub", azure: "Azure Repos", gitlab: "GitLab" } as const;

export function ProjectsPage() {
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const [dialogProject, setDialogProject] = useState<Project | "new" | null>(null);

  return (
    <main className="page">
      <div className="page-heading">
        <div><Typography variant="h5">Projects</Typography><Typography color="text.secondary">Products and local repositories</Typography></div>
        <Button variant="contained" onClick={() => setDialogProject("new")}>+ Add project</Button>
      </div>
      <div className="project-list">
        {projects.map((project) => (
          <button
            type="button"
            className="project-row"
            key={project.id}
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
        ))}
        {projects.length === 0 && <div className="empty-state"><Typography>No projects configured.</Typography></div>}
      </div>

      {dialogProject && (
        <ProjectDialog
          project={dialogProject === "new" ? undefined : dialogProject}
          onClose={() => setDialogProject(null)}
        />
      )}
    </main>
  );
}
