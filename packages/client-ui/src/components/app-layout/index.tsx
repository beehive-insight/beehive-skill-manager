import { Spin } from "antd";
import { useRequest } from "ahooks";
import { Boxes, FolderKanban, Settings, Bot } from "lucide-react";
import { NavLink, Outlet } from "react-router";

import { NotConfigured } from "../not-configured";
import { api, getErrorMessage } from "../../services/api";

const navItems = [
  { to: "/workspace", icon: Boxes, label: "Workspace" },
  { to: "/projects", icon: FolderKanban, label: "Projects" },
  { to: "/copilot", icon: Bot, label: "Copilot" }
] as const;

export function AppLayout() {
  const configCheck = useRequest(() => api.getWorkspaceSummary(), { refreshDeps: [] });

  const isConfigMissing =
    configCheck.error &&
    (() => {
      const msg = getErrorMessage(configCheck.error);
      return msg.includes("workspace.dir") || msg.includes("workspace.dir 缺失");
    })();

  if (configCheck.loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  if (isConfigMissing) {
    return (
      <div className="flex h-screen min-h-0">
        <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-white/[0.06] bg-white/[0.04]">
          <div className="border-b border-white/[0.06] px-4 py-4">
            <div className="text-base font-bold tracking-wide text-white/90">
              <div className="text-2xl">Beehive</div>
              <div className="text-sm">Skill Manager</div>
            </div>
          </div>
        </aside>
        <main className="min-w-0 min-h-0 flex-1 overflow-hidden">
          <NotConfigured onRetry={() => configCheck.refreshAsync()} loading={configCheck.loading} />
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen min-h-0">
      <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-white/[0.06] bg-white/[0.04]">
        <div className="border-b border-white/[0.06] px-4 py-4">
          <div className="text-base font-bold tracking-wide text-white/90">
            <div className="text-2xl">Beehive</div>
            <div className="text-sm">Skill Manager</div>
          </div>
        </div>

        <nav className="flex-1 overflow-auto px-2 py-4">
          <div className="px-2 pb-2 text-[10px] font-medium uppercase tracking-wider text-white/40">Navigation</div>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex h-10 items-center gap-3 rounded-r-md pl-4 text-sm transition-colors ${
                  isActive
                    ? "border-l-[3px] border-l-indigo-500 bg-white/[0.08] text-white"
                    : "border-l-[3px] border-l-transparent text-white/70 hover:bg-white/[0.04] hover:text-white"
                }`
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="text-white">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/[0.06] px-3 py-3">
          <div className="flex h-10 items-center gap-3 rounded-r-md border-l-[3px] border-l-transparent pl-4 text-sm text-white/40">
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings</span>
          </div>
        </div>
      </aside>
      <main className="min-w-0 min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
