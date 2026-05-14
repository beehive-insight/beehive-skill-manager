import { useMemoizedFn, useRequest } from "ahooks";
import { Button, Form, Input, Layout, Modal, message } from "antd";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";

import { ApiErrorAlert } from "@/components/api-error-alert";
import { ViewToolbar } from "@/components/shared/ViewToolbar";
import { tailwindStyle } from "@/styles/tailwind-style";
import { api, getErrorMessage } from "@/services/api";

import { CardView } from "./CardView";
import { TableView } from "./TableView";

const { Header, Content } = Layout;

export default function ProjectsPage() {
  const nav = useNavigate();
  const [form] = Form.useForm<{ projectDir: string; label?: string }>();
  const [addOpen, setAddOpen] = useState(false);
  const [view, setView] = useState<"card" | "list">("card");

  const listReq = useRequest(() => api.listProjects(), { refreshDeps: [] });
  const addReq = useRequest((p: { projectDir: string; label?: string }) => api.addProject(p), { manual: true });
  const delReq = useRequest((id: string) => api.deleteProject(id), { manual: true });

  const projects = listReq.data ?? [];

  const handleView = useMemoizedFn((id: string) => {
    nav(`/projects/${id}/skills`);
  });

  const handleRemove = useMemoizedFn(async (id: string) => {
    try {
      await delReq.runAsync(id);
      await listReq.refreshAsync();
      message.success("Project removed");
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  });

  const onSubmit = async (values: { projectDir: string; label?: string }) => {
    const projectDir = values.projectDir.trim();
    if (!projectDir) return;
    const label = values.label?.trim() || undefined;
    try {
      const created = await addReq.runAsync({ projectDir, label });
      form.resetFields();
      await listReq.refreshAsync();
      message.success("Project added");
      nav(`/projects/${created.id}/skills`);
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  };

  return (
    <Layout>
      <Header className={tailwindStyle.rightPart.header}>
        <div className="flex flex-col justify-center  m-0 font-semibold tracking-tight text-white/90 ">
          <span className="text-[30px] leading-none">Projects</span>
          <span className="text-sm text-white/50 mt-[5px]">管理本地项目目录列表（仅用于 UI 记忆，不是事实源）。</span>
        </div>

        <ViewToolbar
          viewMode={view}
          onViewModeChange={setView}
          onRefresh={() => listReq.refreshAsync()}
          extra={
            <Button type="primary" icon={<Plus size={16} />} onClick={() => setAddOpen(true)}>
              Add
            </Button>
          }
        />
      </Header>
      <Content className={tailwindStyle.rightPart.contentHeight}>
        <ApiErrorAlert error={listReq.error} message="Load failed" />

        {view === "card" ? (
          <CardView projects={projects} loading={listReq.loading} error={listReq.error} onView={handleView} onRemove={handleRemove} />
        ) : (
          <TableView projects={projects} loading={listReq.loading} onView={handleView} onRemove={handleRemove} />
        )}

        <Modal
          title="Add project"
          open={addOpen}
          okText="Add"
          okButtonProps={{ loading: addReq.loading }}
          onCancel={() => setAddOpen(false)}
          onOk={() => form.submit()}
          destroyOnHidden
        >
          <Form
            form={form}
            layout="vertical"
            onFinish={async (values) => {
              await onSubmit(values);
              setAddOpen(false);
            }}
          >
            <Form.Item name="projectDir" label="Project Dir" rules={[{ required: true, message: "projectDir 必填" }]}>
              <Input placeholder="E:\\path\\to\\project" autoComplete="off" />
            </Form.Item>
            <Form.Item name="label" label="Label (optional)">
              <Input placeholder="display name" />
            </Form.Item>
          </Form>
        </Modal>
      </Content>
    </Layout>
  );
}
