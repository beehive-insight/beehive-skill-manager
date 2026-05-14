import { useLatest, useRequest } from "ahooks";
import { Button, Input, Modal, Popconfirm, Select, Table, Tag, Tooltip, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Search, Trash2, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { useParams } from "react-router";

import type { SkillSummary } from "@beehive-insight/skills-contracts";

import { ApiErrorAlert } from "../../../components/api-error-alert";
import { DriftTag } from "../../../components/shared/DriftTag";
import { api, getErrorMessage } from "../../../services/api";
import InstallUpgradePanel from "./install-upgrade-panel";

function getDriftStatus(s: SkillSummary): "clean" | "modified" | "conflict" | "unknown" {
  if (s.drift) return "modified";
  return "clean";
}

function getWorkspaceSyncTag(sync: SkillSummary["workspaceSyncStatus"]): {
  label: string;
  className: string;
} {
  switch (sync) {
    case "synced":
      return { label: "Synced", className: "border-none! bg-emerald-500/15! text-emerald-300" };
    case "project_modified":
      return { label: "Local Modified", className: "border-none! bg-amber-500/15! text-amber-300" };
    case "workspace_changed":
      return { label: "Workspace Newer", className: "border-none! bg-sky-500/15! text-sky-300" };
    default:
      return { label: "Unknown", className: "border-none! bg-white/10! text-white/55" };
  }
}

export default function ProjectSkillsPage() {
  const params = useParams();
  const projectId = String(params.projectId ?? "");

  const summaryReq = useRequest(() => api.getProjectSummary(projectId), { refreshDeps: [projectId] });
  const pushReq = useRequest((skillId: string) => api.push(projectId, { skillId }), { manual: true });
  const uninstallReq = useRequest((skillIds: string[]) => api.uninstall(projectId, { skillIds, force: false }), { manual: true });
  
  const [searchText, setSearchText] = useState("");
  const [syncFilter, setSyncFilter] = useState<string | undefined>(undefined);

  const allRows = useMemo(() => (summaryReq.data?.skills ?? []).slice().sort((a, b) => a.id.localeCompare(b.id)), [summaryReq.data?.skills]);
  
  const rows = useMemo(() => {
    return allRows.filter((r) => {
      const matchSearch = !searchText || r.id.toLowerCase().includes(searchText.toLowerCase());
      const matchSync = !syncFilter || r.workspaceSyncStatus === syncFilter;
      return matchSearch && matchSync;
    });
  }, [allRows, searchText, syncFilter]);

  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const selectedSkillIds = useMemo(() => selectedRowKeys.map((k) => String(k)), [selectedRowKeys]);
  const latest = useLatest({ summaryReq, pushReq, uninstallReq });

  const columns = useMemo<ColumnsType<SkillSummary>>(
    () => [
      {
        title: "ID",
        dataIndex: "id",
        width: "20%",
        ellipsis: true,
        render: (v) => <span className="text-sm text-white/80">{v}</span>
      },
      {
        title: "Version",
        dataIndex: "version",
        width: "12%",
        render: (v) => {
          const isInvalid = v === "0.0.0";
          return (
            <span className={`font-mono text-sm ${isInvalid ? "text-amber-400" : "text-white/70"}`}>
              {v}
            </span>
          );
        }
      },
      {
        title: "Target",
        dataIndex: "target",
        width: "15%",
        ellipsis: true,
        render: (v) => <Tag className="border-none! bg-[rgba(59,130,246,0.15)]! text-[#60a5fa]">{v}</Tag>
      },
      {
        title: "Drift",
        dataIndex: "drift",
        width: "10%",
        render: (_v, r) => {
          const status = getDriftStatus(r);
          return (
            <Tooltip
              title={
                r.driftSummary
                  ? `added: ${r.driftSummary.added.length}, modified: ${r.driftSummary.modified.length}, deleted: ${r.driftSummary.deleted.length}`
                  : undefined
              }
            >
              <DriftTag status={status} />
            </Tooltip>
          );
        }
      },
      {
        title: "Sync",
        dataIndex: "workspaceSyncStatus",
        width: "16%",
        render: (_v, r) => {
          const tag = getWorkspaceSyncTag(r.workspaceSyncStatus);
          const detail = [
            r.workspaceVersion ? `workspace version: ${r.workspaceVersion}` : undefined,
            r.workspaceUpdatedAt ? `updatedAt: ${r.workspaceUpdatedAt}` : undefined
          ]
            .filter(Boolean)
            .join("\n");
          return (
            <Tooltip title={detail || undefined}>
              <Tag className={tag.className}>{tag.label}</Tag>
            </Tooltip>
          );
        }
      },
      {
        title: "Actions",
        width: "21%",
        render: (_v, r) => (
          <div className="flex items-center gap-2">
            <Button
              icon={<Upload size={16} />}
              size="small"
              className="border-app-border-subtle text-white/70 hover:text-white!"
              loading={latest.current.pushReq.loading}
              onClick={() => {
                Modal.confirm({
                  title: "确认 push managed files?",
                  content: `skill: ${r.id}`,
                  okText: "Push",
                  onOk: async () => {
                    try {
                      await latest.current.pushReq.runAsync(r.id);
                      await latest.current.summaryReq.refreshAsync();
                      message.success("Push 完成");
                    } catch (e) {
                      message.error(getErrorMessage(e));
                    }
                  }
                });
              }}
            >
              Push
            </Button>
            <Popconfirm
              title="确认卸载?"
              description={`skill: ${r.id}`}
              okText="Uninstall"
              okButtonProps={{ danger: true }}
              onConfirm={async () => {
                try {
                  await latest.current.uninstallReq.runAsync([r.id]);
                  await latest.current.summaryReq.refreshAsync();
                  message.success("Uninstall 完成");
                } catch (e) {
                  message.error(getErrorMessage(e));
                }
              }}
            >
              <Button
                size="small"
                icon={<Trash2 size={14} />}
                className="text-red-400 border-red-500/30 hover:bg-red-500/10!"
                loading={latest.current.uninstallReq.loading}
              >
                Uninstall
              </Button>
            </Popconfirm>
          </div>
        )
      },
      {
        title: "Dir",
        dataIndex: "dir",
        width: "17%",
        ellipsis: true,
        render: (v) => (
          <Tooltip title={v}>
            <span className="block max-w-[200px] truncate text-xs text-white/50">{v}</span>
          </Tooltip>
        )
      }
    ],
    []
  );

  const enableVirtual = rows.length > 50;

  return (
    <div>
      <InstallUpgradePanel projectId={projectId} onChanged={() => summaryReq.refreshAsync()} />

      <div className="rounded-xl bg-app-panel border border-app-border-subtle">
        <div className="flex items-center justify-between border-b border-app-border-subtle px-5 py-4">
          <div className="flex items-center gap-6">
            <h3 className="m-0 text-base font-medium text-white/90">Installed skills ({rows.length})</h3>
            
            <div className="flex items-center gap-3">
              <Input
                placeholder="Search by ID"
                prefix={<Search size={14} className="text-white/40" />}
                allowClear
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="w-48! h-8! bg-white/5! border-white/10! text-white/80! placeholder:text-white/30!"
              />
              <Select
                placeholder="Sync Status"
                allowClear
                value={syncFilter}
                onChange={setSyncFilter}
                className="w-40! h-8!"
                popupClassName="bg-[#1e2128] border border-white/10"
                options={[
                  { label: "Synced", value: "synced" },
                  { label: "Local Modified", value: "project_modified" },
                  { label: "Workspace Newer", value: "workspace_changed" },
                  { label: "Unknown", value: "unknown" }
                ]}
              />
            </div>
          </div>
          <Button onClick={() => summaryReq.refreshAsync()} loading={summaryReq.loading}>
            Refresh
          </Button>
        </div>

        <ApiErrorAlert error={summaryReq.error} message="Load failed" />

        <Table<SkillSummary>
          rowKey="id"
          columns={columns}
          dataSource={rows}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys as Array<string | number>)
          }}
          loading={summaryReq.loading}
          pagination={false}
          size="small"
          className="skills-table"
          virtual={enableVirtual}
          scroll={enableVirtual ? { y: 600 } : undefined}
          locale={{
            emptyText: summaryReq.loading ? null : (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <h3 className="m-0 text-base font-medium text-white/60">No installed skills</h3>
              </div>
            )
          }}
        />
      </div>

      {selectedSkillIds.length > 0 && (
        <div className="fixed right-6 top-20 z-50 flex items-center gap-3 rounded-lg bg-app-panel px-4 py-2 shadow-2xl backdrop-blur-lg">
          <span className="text-sm text-white/70">{selectedSkillIds.length} selected</span>
          <Popconfirm
            title={`确认卸载选中的 ${selectedSkillIds.length} 项?`}
            description={selectedSkillIds.join(", ")}
            okText="Uninstall"
            okButtonProps={{ danger: true }}
            onConfirm={async () => {
              try {
                await uninstallReq.runAsync(selectedSkillIds);
                setSelectedRowKeys([]);
                await summaryReq.refreshAsync();
                message.success("Bulk uninstall 完成");
              } catch (e) {
                message.error(getErrorMessage(e));
              }
            }}
          >
            <Button
              danger
              icon={<Trash2 size={16} />}
              loading={uninstallReq.loading}
            >
              Bulk Uninstall
            </Button>
          </Popconfirm>
        </div>
      )}
    </div>
  );
}
