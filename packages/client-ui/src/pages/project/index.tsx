import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { Navigate, Outlet, useNavigate, useParams } from "react-router";
import { Button, Layout } from "antd";

import { cx } from "../../utils/cx";
import { useAppStore } from "../../stores/appStore";
import { ProjectTopTabs } from "../../components/project-top-tabs";
import { tailwindStyle } from "../../styles/tailwind-style";

const { Header, Content } = Layout;

export default function ProjectLayout() {
  const navigate = useNavigate();
  const params = useParams();
  const projectId = String(params.projectId ?? "");
  const setLastProjectId = useAppStore((s) => s.setLastProjectId);

  useEffect(() => {
    setLastProjectId(projectId);
  }, [projectId, setLastProjectId]);

  if (!projectId) return <Navigate to="/projects" replace />;

  return (
    <Layout>
      <Header className={tailwindStyle.rightPart.header}>
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="text"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate("/projects")}
            className="text-white/70 hover:text-white"
          />
          <div className="flex flex-col">
            <span className="text-[30px] leading-none font-semibold tracking-tight text-white/90">Project</span>
            <span className="text-sm text-white/50 mt-[5px]">{projectId}</span>
          </div>
        </div>
        <ProjectTopTabs projectId={projectId} />
      </Header>
      <Content className={cx(tailwindStyle.rightPart.contentHeight, "overflow-auto")}>
        <Outlet />
      </Content>
    </Layout>
  );
}
