import { useRequest } from "ahooks";
import { Spin } from "antd";
import { useParams } from "react-router";

import { ApiErrorAlert } from "../../../components/api-error-alert";
import { EmptyState } from "../../../components/empty-state";
import { JsonViewer } from "../../../components/json-viewer";
import { api } from "../../../services/api";

export default function DoctorPage() {
  const params = useParams();
  const projectId = String(params.projectId ?? "");

  const req = useRequest(() => api.getProjectDoctor(projectId), { refreshDeps: [projectId] });

  return (
    <div className="rounded-xl bg-app-panel border border-app-border-subtle">
      <div className="border-b border-app-border-subtle px-5 py-4">
        <h3 className="m-0 text-base font-medium text-white/90">Doctor</h3>
      </div>
      <div className="p-5">
        <ApiErrorAlert error={req.error} message="Load failed" />
        {req.loading ? (
          <div className="py-8 text-center">
            <Spin />
          </div>
        ) : req.data == null ? (
          <EmptyState title="No data" />
        ) : (
          <JsonViewer value={req.data} />
        )}
      </div>
    </div>
  );
}
