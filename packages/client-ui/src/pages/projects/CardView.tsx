import { Button, Popconfirm, Tag, Typography } from "antd";
import { FolderOpen, Trash2 } from "lucide-react";

import type { ProjectRef } from "@beehive-insight/skills-contracts";

import { EmptyState } from "@/components/empty-state";
import { GlassCard } from "@/components/shared/GlassCard";
import { getProjectType } from "./shared";

interface CardViewProps {
  projects: ProjectRef[];
  loading: boolean;
  error: unknown;
  onView: (id: string) => void;
  onRemove: (id: string) => Promise<void>;
}

export function CardView({ projects, loading, error, onView, onRemove }: CardViewProps) {
  if (projects.length === 0 && !loading && !error) {
    return <EmptyState icon={FolderOpen} title="No projects yet" description="添加一个本地项目目录开始使用。" />;
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {projects.map((p) => (
        <GlassCard key={p.id} enableHover>
          <h3 className="m-0 truncate pr-20 text-sm font-medium text-white/90">{p.label ?? p.id}</h3>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-white/40">Type: </span>
              <Tag color={getProjectType(p.projectDir) === "Git" ? "blue" : "default"} className="m-0!">
                {getProjectType(p.projectDir)}
              </Tag>
            </div>
            <div className="truncate">
              <span className="text-white/40">Dir: </span>
              <span className="text-white/60">{p.projectDir}</span>
            </div>
            <Typography.Text copyable={{ text: p.id }} className="text-xs text-white/40">
              ID: {p.id}
            </Typography.Text>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              size="small"
              className="border-app-border-subtle text-white/70 hover:text-white!"
              onClick={() => onView(p.id)}
            >
              View
            </Button>
            <Popconfirm
              title="确认移除该项目?"
              description={p.label ? `${p.label} (${p.id})` : p.id}
              okText="Remove"
              okButtonProps={{ danger: true }}
              onConfirm={() => onRemove(p.id)}
            >
              <Button size="small" icon={<Trash2 size={14} />} className="text-red-400! border-red-500/30! hover:bg-red-500/10!">
                Remove
              </Button>
            </Popconfirm>
          </div>
        </GlassCard>
      ))}
    </div>
  );
}
