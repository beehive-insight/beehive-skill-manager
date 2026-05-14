import { useMemo } from "react";
import { List, Modal, Select, Space, Tag, Typography } from "antd";

import type { AllowedConflictAction } from "@beehive-insight/skills-contracts";

import type { ConflictRow } from "./utils";

function renderFileList(title: string, files: string[]) {
  return (
    <div>
      <div className="mb-1 text-xs text-white/70">{title}</div>
      {files.length === 0 ? (
        <Typography.Text type="secondary">(none)</Typography.Text>
      ) : (
        <div className="max-h-[200px] overflow-y-auto rounded-md border border-white/10">
          <List
            size="small"
            dataSource={files}
            renderItem={(it) => (
              <List.Item className="px-3 py-1.5">
                <Typography.Text className="text-xs" ellipsis title={it}>
                  {it}
                </Typography.Text>
              </List.Item>
            )}
          />
        </div>
      )}
    </div>
  );
}

export function ConflictResolutionModal(props: {
  open: boolean;
  conflicts: ConflictRow[];
  resolutions: Record<string, AllowedConflictAction | undefined>;
  onChange: (next: Record<string, AllowedConflictAction | undefined>) => void;
  onOk: () => void;
  onCancel: () => void;
}) {
  const sorted = useMemo(() => props.conflicts.slice().sort((a, b) => a.skillId.localeCompare(b.skillId)), [props.conflicts]);

  return (
    <Modal open={props.open} title="Resolve conflicts" width={920} okText="Confirm" onOk={props.onOk} onCancel={props.onCancel} destroyOnHidden>
      <div className="grid grid-cols-1 gap-4">
        {sorted.length === 0 ? <Typography.Text type="secondary">No conflicts</Typography.Text> : null}
        {sorted.map((c) => (
          <div key={c.skillId} className="rounded-md border border-white/10 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <Space size={8}>
                <Typography.Text strong>{c.skillId}</Typography.Text>
                <Tag color={c.kind === "drift" ? "warning" : "default"}>{c.kind}</Tag>
              </Space>
              <Space size={8}>
                <Typography.Text type="secondary">Action</Typography.Text>
                <Select
                  style={{ minWidth: 220 }}
                  value={props.resolutions[c.skillId]}
                  onChange={(v) => props.onChange({ ...props.resolutions, [c.skillId]: v })}
                  options={c.allowedActions.map((a) => ({ label: a, value: a }))}
                  placeholder="Select action..."
                />
              </Space>
            </div>

            {c.kind === "drift" && c.driftSummary ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {renderFileList("Added", c.driftSummary.added)}
                {renderFileList("Modified", c.driftSummary.modified)}
                {renderFileList("Deleted", c.driftSummary.deleted)}
              </div>
            ) : (
              <Typography.Text type="secondary">No drift summary</Typography.Text>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
