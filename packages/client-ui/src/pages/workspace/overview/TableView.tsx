import { useLatest } from "ahooks";
import { Button, Modal, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { ArrowUpCircle, FileText } from "lucide-react";
import { useMemo } from "react";

import type { WorkspaceSkill } from "@beehive-insight/skills-contracts";

import { EmptyState } from "@/components/empty-state";
import { ScrollTable } from "@/components/ui-antd-table";

interface TableViewProps {
  skills: WorkspaceSkill[];
  loading: boolean;
  publishLoading: boolean;
  onPublish: (skillId: string) => Promise<void>;
  onViewFiles: (skillId: string) => void;
}

export function TableView({ skills, loading, publishLoading, onPublish, onViewFiles }: TableViewProps) {
  const latest = useLatest({ onPublish, onViewFiles, publishLoading });

  const columns = useMemo<ColumnsType<WorkspaceSkill>>(
    () => [
      { title: "ID", dataIndex: "id", width: 240, ellipsis: true },
      {
        title: "Version",
        dataIndex: "version",
        width: 140,
        render: (v) => {
          const isValid = v && v !== "0.0.0";
          return <span className={`font-mono text-sm ${isValid ? "text-emerald-400" : "text-amber-400"}`}>{v ?? "unknown"}</span>;
        }
      },
      {
        title: "Files",
        width: 140,
        render: (_v, r) => {
          const count = r.files?.length ?? 0;
          return count > 0 ? <span className="text-xs text-white/60">{count} files</span> : <span className="text-xs text-white/40">none</span>;
        }
      },
      {
        title: "Actions",
        width: 240,
        render: (_v, r) => (
          <div className="flex items-center gap-2">
            <Button
              type="primary"
              icon={<ArrowUpCircle size={16} />}
              size="small"
              loading={latest.current.publishLoading}
              disabled={!r.version}
              onClick={() => {
                Modal.confirm({
                  title: "确认发布 artifact?",
                  content: `skill: ${r.id}${r.version ? `@${r.version}` : ""}`,
                  okText: "Publish",
                  onOk: () => latest.current.onPublish(r.id)
                });
              }}
            >
              Publish
            </Button>
            <Button icon={<FileText size={16} />} size="small" onClick={() => latest.current.onViewFiles(r.id)}>
              View Files
            </Button>
          </div>
        )
      },
      {
        title: "Dir",
        dataIndex: "dir",
        ellipsis: true,
        render: (v) => (
          <Tooltip title={v}>
            <span className="block max-w-[500px] truncate text-xs text-white/60">{v}</span>
          </Tooltip>
        )
      }
    ],
    [latest]
  );

  return (
    <ScrollTable<WorkspaceSkill>
      rowKey="id"
      columns={columns}
      dataSource={skills}
      loading={loading}
      pagination={false}
      size="small"
      locale={{
        emptyText: loading ? null : <EmptyState title="No skills" description="当前 workspace/packages 下没有可用的 skill 源目录。" />
      }}
    />
  );
}
