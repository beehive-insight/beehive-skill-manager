import { useMemoizedFn, useRequest } from "ahooks";
import { Button, Form, Input, Modal, message } from "antd";
import { Import } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";

import { cx } from "@/utils/cx";
import { ApiErrorAlert } from "@/components/api-error-alert";
import { ViewToolbar } from "@/components/shared/ViewToolbar";
import { api, getErrorMessage } from "@/services/api";

import { CardView } from "./CardView";
import { TableView } from "./TableView";

export default function WorkspaceOverviewPage() {
  const nav = useNavigate();
  const skillsReq = useRequest(() => api.listWorkspaceSkills());
  const publishReq = useRequest((skillId: string) => api.publishWorkspaceSkill({ skillId }), { manual: true });
  const importReq = useRequest((body: { skillId: string; fromDir: string }) => api.importWorkspaceSkill(body), { manual: true });

  const [form] = Form.useForm<{ skillId: string; fromDir: string }>();
  const [view, setView] = useState<"card" | "list">("card");
  const [importOpen, setImportOpen] = useState(false);

  const skills = skillsReq.data ?? [];

  const handlePublish = useMemoizedFn(async (skillId: string) => {
    try {
      const out = await publishReq.runAsync(skillId);
      message.success(out.status === "unchanged" ? "Artifact 已存在（内容一致）" : "Publish 完成");
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  });

  const handleViewFiles = useMemoizedFn((skillId: string) => {
    nav(`/workspace/docs?skillId=${encodeURIComponent(skillId)}`);
  });

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 shrink-0 flex justify-between items-center">
        <span className="text-sm text-white/50">Skills · {skills.length ?? "-"}</span>
        <ViewToolbar
          viewMode={view}
          onViewModeChange={setView}
          onRefresh={() => skillsReq.refreshAsync()}
          extra={
            <Button type="primary" icon={<Import size={16} />} onClick={() => setImportOpen(true)}>
              Import
            </Button>
          }
        />
      </div>

      <div className={cx("min-h-0 flex-1", { "overflow-hidden": view === "list", "overflow-auto": view === "card" })}>
        <ApiErrorAlert error={skillsReq.error} message="Load failed" />

        {view === "card" ? (
          <CardView
            skills={skills}
            loading={skillsReq.loading}
            error={skillsReq.error}
            publishLoading={publishReq.loading}
            publishingSkillId={publishReq.params?.[0]}
            onPublish={handlePublish}
            onViewFiles={handleViewFiles}
          />
        ) : (
          <TableView
            skills={skills}
            loading={skillsReq.loading}
            publishLoading={publishReq.loading}
            onPublish={handlePublish}
            onViewFiles={handleViewFiles}
          />
        )}
      </div>

      <Modal
        title="Import (overwrite packages/<skillId>/)"
        open={importOpen}
        okText="Import"
        okButtonProps={{ danger: true, loading: importReq.loading }}
        onCancel={() => setImportOpen(false)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <div className="mb-3 rounded-lg bg-[rgba(248,113,113,0.1)] border border-[rgba(248,113,113,0.2)] p-3 text-xs text-[#f87171]">
          <p className="m-0 font-medium">导入会覆盖 workspace 真源目录</p>
          <p className="m-0 mt-1 text-white/60">导入前会将现有目录重命名为 packages/&lt;skillId&gt;.backup.&lt;timestamp&gt;/ 作为回退点。</p>
        </div>
        <Form
          form={form}
          layout="vertical"
          onFinish={async (values) => {
            const skillId = values.skillId.trim();
            const fromDir = values.fromDir.trim();
            if (!skillId || !fromDir) return;
            try {
              const out = await importReq.runAsync({ skillId, fromDir });
              message.success(out.backupDir ? "Import 完成（已备份旧目录）" : "Import 完成");
              form.resetFields();
              await skillsReq.refreshAsync();
              setImportOpen(false);
            } catch (e) {
              message.error(getErrorMessage(e));
            }
          }}
        >
          <Form.Item name="skillId" label="Skill ID" rules={[{ required: true, message: "skillId 必填" }]}>
            <Input placeholder="skill-foo" />
          </Form.Item>
          <Form.Item name="fromDir" label="From Dir" rules={[{ required: true, message: "fromDir 必填" }]}>
            <Input placeholder="E:\\path\\to\\skill-foo" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
