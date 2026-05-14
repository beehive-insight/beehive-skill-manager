import { useState } from "react";
import { useMemoizedFn, useRequest } from "ahooks";
import { message, Tooltip } from "antd";
import { Info } from "lucide-react";

import { cx } from "@/utils/cx";
import { ApiErrorAlert } from "@/components/api-error-alert";
import { ViewToolbar } from "@/components/shared/ViewToolbar";
import { api, getErrorMessage } from "@/services/api";

import { CardView } from "./CardView";
import { TableView } from "./TableView";

export default function WorkspaceArtifactsPage() {
  const listReq = useRequest(() => api.listWorkspaceArtifacts(), { refreshDeps: [] });
  const delReq = useRequest((body: { skillId: string; version: string }) => api.deleteWorkspaceArtifact(body), { manual: true });
  const [view, setView] = useState<"card" | "list">("card");

  const data = listReq.data ?? [];

  const handleDelete = useMemoizedFn(async (skillId: string, version: string) => {
    try {
      await delReq.runAsync({ skillId, version });
      await listReq.refreshAsync();
      message.success("Artifact deleted");
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  });

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 shrink-0 flex justify-between items-center">
        <div className="flex items-baseline gap-2">
          <span className="text-sm text-white/50">Artifacts · {data.length ?? "-"}</span>
          <Tooltip
            trigger="click"
            placement="right"
            title={
              <span className={cx("text-xs text-white/50")}>删除 artifact 只影响发布产物（storage），不会删除 workspace 真源目录（packages）。</span>
            }
          >
            <Info className="h-3.5 w-3.5 shrink-0 text-white/50 cursor-pointer" />
          </Tooltip>
        </div>
        <ViewToolbar viewMode={view} onViewModeChange={setView} onRefresh={() => listReq.refreshAsync()} />
      </div>

      <div className={cx("min-h-0 flex-1", { "overflow-hidden": view === "list", "overflow-auto": view === "card" })}>
        <ApiErrorAlert error={listReq.error} message="Load failed" />

        {view === "card" ? (
          <CardView data={data} loading={listReq.loading} error={listReq.error} deleteLoading={delReq.loading} onDelete={handleDelete} />
        ) : (
          <TableView data={data} loading={listReq.loading} deleteLoading={delReq.loading} onDelete={handleDelete} />
        )}
      </div>
    </div>
  );
}
