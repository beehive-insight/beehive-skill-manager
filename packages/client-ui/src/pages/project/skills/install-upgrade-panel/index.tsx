import { useRequest, useSetState } from "ahooks";
import { Button, Form, Input, Select, Space, message, notification } from "antd";
import { AlertTriangle, ArrowUpCircle, CheckCircle2, Download, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";

import type { AllowedConflictAction, ApplyItemResult, PrepareItemResult } from "@beehive-insight/skills-contracts";

import { ApiErrorAlert } from "../../../../components/api-error-alert";
import { api, getErrorMessage } from "../../../../services/api";
import { ConflictResolutionModal, collectConflicts, type ConflictRow } from "../conflict-resolution-modal";

function parseSkillIds(input: string): string[] {
  const parts = input
    .split(/[\s,]+/g)
    .map((s) => s.trim())
    .filter(Boolean);
  const uniq = Array.from(new Set(parts));
  uniq.sort((a, b) => a.localeCompare(b));
  return uniq;
}

function summarizePrepare(items: PrepareItemResult[]) {
  let ready = 0;
  let conflict = 0;
  let error = 0;
  const errors: Array<{ skillId: string; error: string }> = [];
  for (const it of items) {
    if (it.status === "ready") ready += 1;
    if (it.status === "conflict") conflict += 1;
    if (it.status === "error") {
      error += 1;
      errors.push({ skillId: it.skillId, error: it.error });
    }
  }
  return { ready, conflict, error, errors };
}

function summarizeApply(items: ApplyItemResult[]) {
  let ok = 0;
  let skipped = 0;
  let error = 0;
  const errors: Array<{ skillId: string; error: string }> = [];
  for (const it of items) {
    if (it.status === "ok") ok += 1;
    if (it.status === "skipped") skipped += 1;
    if (it.status === "error") {
      error += 1;
      errors.push({ skillId: it.skillId, error: it.error });
    }
  }
  return { ok, skipped, error, errors };
}

function OperationPreview(props: {
  prepared: { mode: string; source: string; skillIds: string[] } | null;
  conflicts: ConflictRow[];
  resolutions: Record<string, AllowedConflictAction>;
  onResolve: () => void;
}) {
  if (!props.prepared) return null;

  const { skillIds } = props.prepared;
  const conflictCount = props.conflicts.length;
  const resolvedCount = props.conflicts.filter((c) => props.resolutions[c.skillId]).length;
  const allResolved = conflictCount === resolvedCount;

  return (
    <div className="mb-6 rounded-xl bg-white/5 border border-white/10 p-4 animate-slide-up">
      <div className="flex items-center justify-between">
        <Space size="middle" className="flex-1">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} className="text-emerald-400" />
            <span className="text-sm font-medium text-white/90">{skillIds.length} Skill(s) Ready</span>
          </div>
          {conflictCount > 0 && (
            <div className="flex items-center gap-2 border-l border-white/10 pl-4">
              <AlertTriangle size={18} className={allResolved ? "text-emerald-400" : "text-amber-400"} />
              <span className="text-sm font-medium text-white/90">
                {conflictCount} Conflicts {allResolved ? "(Resolved)" : `(${resolvedCount}/${conflictCount} resolved)`}
              </span>
            </div>
          )}
        </Space>
        {conflictCount > 0 && !allResolved && (
          <Button size="small" onClick={props.onResolve} className="border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20!">
            Resolve Conflicts
          </Button>
        )}
      </div>
      <div className="mt-2 text-xs text-white/40 truncate">Target: {skillIds.join(", ")}</div>
    </div>
  );
}

export default function InstallUpgradePanel(props: { projectId: string; onChanged: () => void }) {
  const [form, setForm] = useSetState<{ skillIds: string; version: string; source: "workspace" | "dir" }>({
    skillIds: "",
    version: "",
    source: "workspace"
  });
  const [conflicts, setConflicts] = useState<ConflictRow[]>([]);
  const [resolutions, setResolutions] = useSetState<Record<string, AllowedConflictAction>>({});
  const [mode, setMode] = useState<"install" | "upgrade">("install");
  const [conflictOpen, setConflictOpen] = useState(false);
  const [prepared, setPrepared] = useState<{
    mode: "install" | "upgrade";
    source: "workspace" | "dir";
    skillIds: string[];
    version?: string;
  } | null>(null);

  const prepareReq = useRequest(
    async (args: { mode: "install" | "upgrade"; source: "workspace" | "dir"; skillIds: string[]; version?: string }) => {
      if (args.mode === "install") {
        return await api.installPrepare(props.projectId, {
          source: args.source,
          items: args.skillIds.map((skillId) => ({
            skillId,
            version: args.source === "workspace" ? args.version : undefined
          }))
        });
      }
      return await api.upgradePrepare(props.projectId, {
        source: args.source,
        items: args.skillIds.map((skillId) => ({
          skillId,
          toVersion: args.source === "workspace" ? args.version : undefined
        }))
      });
    },
    { manual: true }
  );

  const applyReq = useRequest(
    async (args: { mode: "install" | "upgrade"; source: "workspace" | "dir"; skillIds: string[]; version?: string }) => {
      const reso = Object.entries(resolutions)
        .map(([skillId, action]) => ({ skillId, action }))
        .filter((x) => Boolean(x.action)) as Array<{ skillId: string; action: AllowedConflictAction }>;
      if (args.mode === "install") {
        return await api.installApply(props.projectId, {
          source: args.source,
          items: args.skillIds.map((skillId) => ({
            skillId,
            version: args.source === "workspace" ? args.version : undefined
          })),
          resolutions: reso.length > 0 ? reso : undefined
        });
      }
      return await api.upgradeApply(props.projectId, {
        source: args.source,
        items: args.skillIds.map((skillId) => ({
          skillId,
          toVersion: args.source === "workspace" ? args.version : undefined
        })),
        resolutions: reso.length > 0 ? reso : undefined
      });
    },
    { manual: true }
  );

  const conflictRows = useMemo(() => conflicts, [conflicts]);
  const hasUnresolvedConflicts = useMemo(() => {
    return conflictRows.some((c) => !resolutions[c.skillId]);
  }, [conflictRows, resolutions]);

  return (
    <div className="mb-6 rounded-xl bg-app-panel border border-app-border-subtle p-5">
      <h3 className="m-0 mb-4 text-base font-medium text-white/90">Operations</h3>
      <Form layout="vertical">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4 mb-6">
          <Form.Item label={<span className="text-sm text-white/70">Mode</span>} className="mb-0">
            <Select
              value={mode}
              onChange={(v) => setMode(v)}
              className="rounded-lg"
              options={[
                { label: "install", value: "install" },
                { label: "upgrade", value: "upgrade" }
              ]}
            />
          </Form.Item>
          <Form.Item label={<span className="text-sm text-white/70">Source</span>} className="mb-0">
            <Select
              value={form.source}
              onChange={(v) => setForm({ source: v })}
              className="rounded-lg"
              options={[
                { label: "workspace", value: "workspace" },
                { label: "dir", value: "dir" }
              ]}
            />
          </Form.Item>
          <Form.Item label={<span className="text-sm text-white/70">Skill ID(s)</span>} required className="mb-0">
            <Input
              value={form.skillIds}
              onChange={(e) => setForm({ skillIds: e.target.value })}
              placeholder="skill-a, skill-b"
              className="rounded-lg"
            />
          </Form.Item>
          <Form.Item label={<span className="text-sm text-white/70">{mode === "install" ? "Version" : "To Version"}</span>} className="mb-0">
            <Input
              value={form.version}
              onChange={(e) => setForm({ version: e.target.value })}
              placeholder={form.source === "workspace" ? "1.2.3" : "(auto)"}
              disabled={form.source === "dir"}
              className="rounded-lg"
            />
          </Form.Item>
        </div>

        <OperationPreview prepared={prepared} conflicts={conflictRows} resolutions={resolutions} onResolve={() => setConflictOpen(true)} />

        <ApiErrorAlert error={prepareReq.error ?? applyReq.error} message="Request failed" className="mb-4" />

        <Space>
          <Button icon={<RefreshCw size={16} />} onClick={() => props.onChanged()}>
            Refresh
          </Button>
          <Button
            icon={<Download size={16} />}
            loading={prepareReq.loading}
            onClick={async () => {
              const skillIds = parseSkillIds(form.skillIds);
              if (skillIds.length === 0) {
                message.error("skillId 必填");
                return;
              }
              const version = form.version.trim();
              if (form.source === "workspace" && !version) {
                message.error("source=workspace 时 version/toVersion 必填");
                return;
              }
              try {
                setConflicts([]);
                setResolutions({});
                const args = { mode, source: form.source, skillIds, version: version || undefined };
                const res = await prepareReq.runAsync(args);
                setPrepared(args);
                const cs = collectConflicts(res.items);
                setConflicts(cs);
                if (cs.length > 0) setConflictOpen(true);
                const sum = summarizePrepare(res.items);
                if (sum.error > 0) {
                  notification.error({
                    message: `Prepare finished with errors (ready=${sum.ready}, conflict=${sum.conflict}, error=${sum.error})`,
                    description: (
                      <div className="text-xs">
                        {sum.errors.map((e) => (
                          <div key={e.skillId}>
                            {e.skillId}: {e.error}
                          </div>
                        ))}
                      </div>
                    )
                  });
                } else {
                  message.success(`Prepare 完成 (ready=${sum.ready}, conflict=${sum.conflict})`);
                }
              } catch (e) {
                message.error(getErrorMessage(e));
              }
            }}
          >
            Prepare
          </Button>
          <Button
            type="primary"
            icon={<ArrowUpCircle size={16} />}
            loading={applyReq.loading}
            disabled={!prepared || hasUnresolvedConflicts}
            style={{
              background: !prepared || hasUnresolvedConflicts ? undefined : "linear-gradient(to right, #6366f1, #9333ea)",
              border: "none"
            }}
            onClick={async () => {
              if (!prepared) {
                message.error("请先 Prepare");
                return;
              }
              if (hasUnresolvedConflicts) {
                const missing = conflictRows.filter((c) => !resolutions[c.skillId]);
                message.error(`存在冲突：请先选择 resolution (${missing.map((x) => x.skillId).join(", ")})`);
                setConflictOpen(true);
                return;
              }
              try {
                const res = await applyReq.runAsync(prepared);
                setConflicts([]);
                setResolutions({});
                setPrepared(null);
                props.onChanged();
                const sum = summarizeApply(res.items);
                if (sum.error > 0) {
                  notification.error({
                    message: `Apply finished with errors (ok=${sum.ok}, skipped=${sum.skipped}, error=${sum.error})`,
                    description: (
                      <div className="text-xs">
                        {sum.errors.map((e) => (
                          <div key={e.skillId}>
                            {e.skillId}: {e.error}
                          </div>
                        ))}
                      </div>
                    )
                  });
                } else {
                  message.success(`Apply 完成 (ok=${sum.ok}, skipped=${sum.skipped})`);
                }
              } catch (e) {
                message.error(getErrorMessage(e));
              }
            }}
          >
            Apply
          </Button>
        </Space>
      </Form>
      <ConflictResolutionModal
        open={conflictOpen}
        conflicts={conflictRows}
        resolutions={resolutions}
        onChange={(next) => setResolutions(next as Record<string, AllowedConflictAction>)}
        onOk={() => {
          const missing = conflictRows.filter((c) => !resolutions[c.skillId]);
          if (missing.length > 0) {
            message.error(`请先为冲突选择 action: ${missing.map((x) => x.skillId).join(", ")}`);
            return;
          }
          setConflictOpen(false);
        }}
        onCancel={() => setConflictOpen(false)}
      />
    </div>
  );
}
