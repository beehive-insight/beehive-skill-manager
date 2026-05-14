import { Tabs } from "antd";
import { useLocation, useNavigate } from "react-router";

const items = [
  { key: "overview", label: "Overview" },
  { key: "artifacts", label: "Artifacts" }
] as const;

export function WorkspaceTopTabs() {
  const nav = useNavigate();
  const loc = useLocation();
  const parts = loc.pathname.split("/").filter(Boolean);
  const rawActive = parts[0] === "workspace" && parts[1] ? parts[1] : "overview";
  const activeKey = items.some((it) => it.key === rawActive) ? rawActive : "overview";

  return (
    <Tabs size="small" activeKey={activeKey} items={items.map((it) => ({ key: it.key, label: it.label }))} onChange={(k) => nav(`/workspace/${k}`)} />
  );
}
