import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useLiveUpdates } from "./hooks/useLiveUpdates";
import { ProjectsPage } from "./pages/ProjectsPage";
import { RunsPage } from "./pages/RunsPage";
import { WorkPage } from "./pages/WorkPage";

export function App() {
  useLiveUpdates();
  return (
    <>
      <header className="app-header">
        <NavLink className="brand" to="/work">Devoly</NavLink>
        <nav>
          <NavLink to="/work">Work</NavLink>
          <NavLink to="/projects">Projects</NavLink>
          <NavLink to="/runs">Runs</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/work" element={<WorkPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/runs" element={<RunsPage />} />
        <Route path="*" element={<Navigate to="/work" replace />} />
      </Routes>
    </>
  );
}
