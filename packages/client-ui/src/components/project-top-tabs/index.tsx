import { Tabs } from "antd";
import { useLocation, useNavigate } from "react-router";

export function ProjectTopTabs(props: { projectId: string }) {
  const nav = useNavigate();
  const loc = useLocation();

  const base = `/projects/${props.projectId}`;
  const pathname = loc.pathname || "";

  const activeKey = pathname.includes(`${base}/config`) ? "config" : pathname.includes(`${base}/doctor`) ? "doctor" : "skills";

  return (
    <Tabs
      size="small"
      activeKey={activeKey}
      items={[
        { key: "skills", label: "Skills" },
        { key: "config", label: "Config" },
        { key: "doctor", label: "Doctor" }
      ]}
      onChange={(k) => nav(`${base}/${k}`)}
    />
  );
}

