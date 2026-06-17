import { useLatest } from "ahooks";
import { Button, Modal } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Trash2 } from "lucide-react";
import { useMemo } from "react";
import type { WorkspaceArtifact } from "@beehive-insight/skills-contracts";

import { EmptyState } from "@/components/empty-state";
import { ScrollTable } from "@/components/ui-antd-table";
import { formatSize } from "@/utils/format";

interface TableViewProps {
  data: WorkspaceArtifact[];
  loading: boolean;
  deleteLoading: boolean;
  onDelete: (skillId: string, version: string) => void;
}

export function TableView({ data, loading, deleteLoading, onDelete }: TableViewProps) {
  const latest = useLatest({ onDelete, deleteLoading });

  const columns = useMemo<ColumnsType<WorkspaceArtifact>>(
    () => [
      { title: "Skill", dataIndex: "skillId", width: 240, ellipsis: true },
      {
        title: "Version",
        dataIndex: "version",
        width: 160,
        render: (v) => <span className="font-mono text-sm text-emerald-400">{String(v)}</span>
      },
      {
        title: "Size",
        dataIndex: "size",
        width: 120,
        render: (v) => <span className="text-xs text-white/60">{formatSize(Number(v))}</span>
      },
      {
        title: "Modified",
        dataIndex: "modifiedAt",
        width: 200,
        render: (v) => <span className="text-xs text-white/60">{String(v)}</span>
      },
      { title: "Path", dataIndex: "path", ellipsis: true, render: (v) => <span className="text-xs text-white/60">{v}</span> },
      {
        title: "Actions",
        width: 120,
        render: (_v, r) => (
          <div className="flex items-center gap-2">
            <Button
              danger
              icon={<Trash2 size={16} />}
              size="small"
              loading={latest.current.deleteLoading}
              onClick={() => {
                Modal.confirm({
                  title: "确认删除该 artifact?",
                  content: `${r.skillId}@${r.version}`,
                  okText: "Delete",
                  okButtonProps: { danger: true },
                  onOk: () => latest.current.onDelete(r.skillId, r.version)
                });
              }}
            >
              Delete
            </Button>
          </div>
        )
      }
    ],
    [latest]
  );

  return (
    <ScrollTable<WorkspaceArtifact>
      rowKey={(r) => `${r.skillId}@${r.version}`}
      columns={columns}
      dataSource={data}
      loading={loading}
      pagination={false}
      size="small"
      locale={{
        emptyText: loading ? null : <EmptyState title="No artifacts" description="当前 storage 下没有发布产物。" />
      }}
    />
  );
}
