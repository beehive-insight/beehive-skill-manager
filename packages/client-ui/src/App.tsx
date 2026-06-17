import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { AppLayout } from "./components/app-layout";
import { ErrorBoundary } from "./components/error-boundary";
import ProjectLayout from "./pages/project";
import ProjectConfigPage from "./pages/project/config";
import DoctorPage from "./pages/project/doctor";
import ProjectSkillsPage from "./pages/project/skills";
import ProjectsPage from "./pages/projects";
import WorkspaceLayout from "./pages/workspace";
import WorkspaceArtifactsPage from "./pages/workspace/artifacts";
import WorkspaceDocsPage from "./pages/workspace/docs";
import WorkspaceOverviewPage from "./pages/workspace/overview";
import { CopilotPage } from "./pages/copilot";

export default function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/workspace" replace />} />
            <Route path="/workspace" element={<WorkspaceLayout />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview" element={<WorkspaceOverviewPage />} />
              <Route path="artifacts" element={<WorkspaceArtifactsPage />} />
              <Route path="docs" element={<WorkspaceDocsPage />} />
            </Route>
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:projectId" element={<ProjectLayout />}>
              <Route index element={<Navigate to="skills" replace />} />
              <Route path="skills" element={<ProjectSkillsPage />} />
              <Route path="config" element={<ProjectConfigPage />} />
              <Route path="doctor" element={<DoctorPage />} />
            </Route>
            <Route path="/copilot" element={<CopilotPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/projects" replace />} />
        </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
