import { Button, Modal, Tooltip } from "antd";
import { ArrowUpCircle, FileText, Import } from "lucide-react";
import type { WorkspaceSkill } from "@beehive-insight/skills-contracts";

import { EmptyState } from "../../../components/empty-state";
import { DriftTag } from "../../../components/shared/DriftTag";
import { GlassCard } from "../../../components/shared/GlassCard";

function getHealthStatus(s: WorkspaceSkill): "clean" | "modified" | "conflict" | "unknown" {
  if (s.errors?.length) return "conflict";
  if (s.hasDoc) return "clean";
  return "unknown";
}

interface CardViewProps {
  skills: WorkspaceSkill[];
  loading: boolean;
  error: unknown;
  publishLoading: boolean;
  publishingSkillId?: string;
  onPublish: (skillId: string) => Promise<void>;
  onViewFiles: (skillId: string) => void;
}

export function CardView({ skills, loading, error, publishLoading, publishingSkillId, onPublish, onViewFiles }: CardViewProps) {
  if (skills.length === 0 && !loading && !error) {
    return <EmptyState icon={Import} title="No skills" description="当前 workspace/packages 下没有可用的 skill 源目录。" />;
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ">
      {skills.map((s) => (
        <GlassCard key={s.id} enableHover>
          <div className="absolute right-3 top-3">
            <DriftTag status={getHealthStatus(s)} />
          </div>
          <h3 className="m-0 truncate pr-20 text-sm font-medium text-white/90">{s.id}</h3>
          <div className="mt-3 space-y-2 text-xs">
            <div className="truncate">
              <span className="text-white/40">Dir: </span>
              <Tooltip title={s.dir}>
                <span className="inline-block max-w-[200px] truncate align-bottom text-white/60">{s.dir}</span>
              </Tooltip>
            </div>
            <div>
              <span className="text-white/40">Version: </span>
              <span className={`font-mono text-sm ${s.version && s.version !== "0.0.0" ? "text-emerald-400" : "text-amber-400"}`}>
                {s.version ?? "unknown"}
              </span>
            </div>
            <div className="whitespace-nowrap">
              <span className="text-white/40">Files: </span>
              {s.files && s.files.length > 0 ? <span className="">{s.files.length}</span> : <span className="text-white/40">none</span>}
            </div>
            {s.errors?.length > 0 && (
              <div>
                <span className="text-white/40">Errors: </span>
                <span className="text-[#f87171]">{s.errors.length}</span>
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              type="primary"
              icon={<ArrowUpCircle size={16} />}
              size="small"
              loading={publishLoading && publishingSkillId === s.id}
              disabled={!s.version}
              onClick={() => {
                Modal.confirm({
                  title: "确认发布 artifact?",
                  content: `skill: ${s.id}${s.version ? `@${s.version}` : ""}`,
                  okText: "Publish",
                  onOk: () => onPublish(s.id)
                });
              }}
            >
              Publish
            </Button>
            <Button icon={<FileText size={16} />} size="small" onClick={() => onViewFiles(s.id)}>
              View Files
            </Button>
          </div>
        </GlassCard>
      ))}
    </div>
  );
}
