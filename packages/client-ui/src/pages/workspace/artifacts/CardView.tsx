import { Button, Modal, Tooltip } from "antd";
import { Trash2, Inbox } from "lucide-react";
import type { WorkspaceArtifact } from "@beehive-insight/skills-contracts";

import { EmptyState } from "@/components/empty-state";
import { GlassCard } from "@/components/shared/GlassCard";
import { formatSize } from "@/utils/format";

interface CardViewProps {
  data: WorkspaceArtifact[];
  loading: boolean;
  error: unknown;
  deleteLoading: boolean;
  onDelete: (skillId: string, version: string) => void;
}

export function CardView({ data, loading, error, deleteLoading, onDelete }: CardViewProps) {
  if (data.length === 0 && !loading && !error) {
    return <EmptyState icon={Inbox} title="No artifacts" description="当前 storage 下没有发布产物。" />;
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {data.map((r) => (
        <GlassCard key={`${r.skillId}@${r.version}`} enableHover>
          <h3 className="m-0 truncate pr-20 text-sm font-medium text-white/90">{r.skillId}</h3>
          <div className="mt-3 space-y-2 text-xs">
            <div>
              <span className="text-white/40">Version: </span>
              <span className="font-mono text-sm text-emerald-400">{String(r.version)}</span>
            </div>
            <div>
              <span className="text-white/40">Size: </span>
              <span className="text-white/60">{formatSize(r.size)}</span>
            </div>
            <div>
              <span className="text-white/40">Modified: </span>
              <span className="text-white/60">{r.modifiedAt}</span>
            </div>
            <div className="truncate">
              <span className="text-white/40">Path: </span>
              <Tooltip title={r.path}>
                <span className="inline-block max-w-[200px] truncate align-bottom text-white/60">{r.path}</span>
              </Tooltip>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <Button
              danger
              icon={<Trash2 size={16} />}
              size="small"
              loading={deleteLoading}
              onClick={() => {
                Modal.confirm({
                  title: "确认删除该 artifact?",
                  content: `${r.skillId}@${r.version}`,
                  okText: "Delete",
                  okButtonProps: { danger: true },
                  onOk: () => onDelete(r.skillId, r.version)
                });
              }}
            >
              Delete
            </Button>
          </div>
        </GlassCard>
      ))}
    </div>
  );
}
