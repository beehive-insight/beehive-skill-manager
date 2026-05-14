import { useRequest } from "ahooks";
import { Popover, Tag, Typography, Layout } from "antd";
import { Info, RefreshCw } from "lucide-react";

import { Outlet } from "react-router";

import { ApiErrorAlert } from "../../components/api-error-alert";
import { EmptyState } from "../../components/empty-state";
import { WorkspaceTopTabs } from "../../components/navigates/WorkspaceTopTabs";
import { api } from "../../services/api";
import { tailwindStyle } from "../../styles/tailwind-style";

const { Header, Content } = Layout;

export default function WorkspaceLayout() {
  const summaryReq = useRequest(() => api.getWorkspaceSummary(), {});

  const summary = summaryReq.data;

  const summaryContent = (
    <div className="w-130 max-w-[70vw]">
      <div
        className="mb-2 flex justify-end cursor-pointer"
        onClick={() => {
          if (summaryReq.loading) return;
          summaryReq.refreshAsync();
        }}
      >
        <RefreshCw size={16} />
      </div>
      <ApiErrorAlert error={summaryReq.error} message="Load failed" className="mb-2" />
      {summaryReq.loading ? (
        <Typography.Text type="secondary">Loading...</Typography.Text>
      ) : summary ? (
        <div className="grid grid-cols-1 gap-2 text-xs whitespace-nowrap">
          <div className="grid grid-cols-[90px_1fr_auto] items-start gap-2">
            <Typography.Text type="secondary">workspace.dir</Typography.Text>
            <Typography.Text className="wrap-break-word">{summary.workspaceDir}</Typography.Text>
            <span />
          </div>
          <div className="grid grid-cols-[90px_1fr_auto] items-start gap-2">
            <Typography.Text type="secondary">packages</Typography.Text>
            <Typography.Text className="wrap-break-word">{summary.packagesDir}</Typography.Text>
            {summary.packagesExists ? <Tag color="success">ok</Tag> : <Tag color="warning">missing</Tag>}
          </div>
          <div className="grid grid-cols-[90px_1fr_auto] items-start gap-2">
            <Typography.Text type="secondary">storage</Typography.Text>
            <Typography.Text className="wrap-break-word">{summary.storageDir}</Typography.Text>
            {summary.storageExists ? <Tag color="success">ok</Tag> : <Tag color="warning">missing</Tag>}
          </div>
        </div>
      ) : (
        <EmptyState title="No data" />
      )}
    </div>
  );

  return (
    <Layout>
      <Header className={tailwindStyle.rightPart.header}>
        <div className="flex flex-col min-w-0 items-start gap-3">
          <span className="m-0  font-semibold tracking-tight text-white/90 text-[30px] leading-none">Workspace</span>
          <div className="flex max-w-full items-center gap-2">
            <span className="text-sm text-white/50">Workspace 真源与发布产物</span>
            <Popover trigger="click" placement="bottomLeft" content={summaryContent}>
              <Info className="h-3.5 w-3.5 shrink-0 text-white/50 cursor-pointer " />
            </Popover>
          </div>
        </div>
        <WorkspaceTopTabs />
      </Header>
      <Content className={tailwindStyle.rightPart.contentHeight}>
        <ApiErrorAlert error={summaryReq.error} message="Workspace config invalid" />
        <Outlet />
      </Content>
    </Layout>
  );
}
