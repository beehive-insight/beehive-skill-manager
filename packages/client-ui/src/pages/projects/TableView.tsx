import { useLatest } from "ahooks";
import { Button, Popconfirm, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Trash2 } from "lucide-react";
import { useMemo } from "react";

import type { ProjectRef } from "@beehive-insight/skills-contracts";

import { EmptyState } from "@/components/empty-state";
import { ScrollTable } from "@/components/ui-antd-table";
import { getProjectType } from "./shared";

interface TableViewProps {
  projects: ProjectRef[];
  loading: boolean;
  onView: (id: string) => void;
  onRemove: (id: string) => Promise<void>;
}

export function TableView({ projects, loading, onView, onRemove }: TableViewProps) {
  const latest = useLatest({ onView, onRemove });

  const columns = useMemo<ColumnsType<ProjectRef>>(
    () => [
      {
        title: "Name",
        dataIndex: "label",
        render: (_v, r) => (
          <div>
            <Button type="link" className="p-0!" onClick={() => latest.current.onView(r.id)}>
              {r.label ?? r.id}
            </Button>
            <div className="mt-0.5">
              <Typography.Text copyable={{ text: r.id }} className="text-xs text-white/40">
                ID: {r.id}
              </Typography.Text>
            </div>
          </div>
        )
      },
      {
        title: "Type",
        width: 100,
        render: (_v, r) => {
          const type = getProjectType(r.projectDir);
          return <Tag color={type === "Git" ? "blue" : "default"}>{type}</Tag>;
        }
      },
      { title: "Project Dir", dataIndex: "projectDir", ellipsis: true },
      {
        title: "Actions",
        width: 220,
        render: (_v, r) => (
          <div className="flex items-center gap-2">
            <Button size="small" className="border-app-border-subtle text-white/70 hover:text-white!" onClick={() => latest.current.onView(r.id)}>
              View
            </Button>
            <Popconfirm
              title="确认移除该项目?"
              description={r.label ? `${r.label} (${r.id})` : r.id}
              okText="Remove"
              okButtonProps={{ danger: true }}
              onConfirm={() => latest.current.onRemove(r.id)}
            >
              <Button size="small" icon={<Trash2 size={14} />} className="text-red-400! border-red-500/30! hover:bg-red-500/10!">
                Remove
              </Button>
            </Popconfirm>
          </div>
        )
      }
    ],
    [latest]
  );

  return (
    <ScrollTable<ProjectRef>
      rowKey="id"
      columns={columns}
      dataSource={projects}
      loading={loading}
      pagination={false}
      size="small"
      locale={{
        emptyText: loading ? null : <EmptyState title="No projects yet" description="添加一个本地项目目录开始使用。" />
      }}
    />
  );
}
