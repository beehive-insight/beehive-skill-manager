import { useRequest } from "ahooks";
import { Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useMemo } from "react";
import { useParams } from "react-router";

import { ApiErrorAlert } from "../../../components/api-error-alert";
import { JsonViewer } from "../../../components/json-viewer";
import { api } from "../../../services/api";

type Row = { key: string; source: string; value: unknown };

export default function ProjectConfigPage() {
  const params = useParams();
  const projectId = String(params.projectId ?? "");

  const req = useRequest(() => api.getProjectConfig(projectId), { refreshDeps: [projectId] });

  const columns = useMemo<ColumnsType<Row>>(
    () => [
      { title: "Key", dataIndex: "key", width: 320, ellipsis: true },
      { title: "Source", dataIndex: "source", width: 120 },
      { title: "Value", dataIndex: "value", render: (v) => <JsonViewer value={v} copy={false} /> }
    ],
    []
  );

  const data: Row[] = (req.data ?? []).map((e) => ({ key: e.key, source: String(e.source), value: e.value }));

  return (
    <div className="rounded-xl bg-app-panel border border-app-border-subtle">
      <div className="border-b border-app-border-subtle px-5 py-4">
        <h3 className="m-0 text-base font-medium text-white/90">Config</h3>
      </div>
      <div className="p-5">
        <ApiErrorAlert error={req.error} message="Load failed" />
        <Table<Row> rowKey="key" columns={columns} dataSource={data} loading={req.loading} pagination={false} size="small" />
      </div>
    </div>
  );
}
