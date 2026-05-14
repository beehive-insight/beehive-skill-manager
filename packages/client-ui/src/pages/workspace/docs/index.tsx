import { useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useRequest, useMemoizedFn, useSetState } from "ahooks";
import { Alert, Button, Tree, Typography, message } from "antd";
import type { DataNode } from "antd/es/tree";
import { ArrowLeft, Copy } from "lucide-react";

import type { WorkspaceSkillFile } from "@beehive-insight/skills-contracts";

import { AsyncContent } from "@/components/async-content";
import { api } from "@/services/api";
import { formatSize } from "@/utils/format";

export default function WorkspaceDocsPage() {
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const skillId = (sp.get("skillId") ?? "").trim();

  const [state, setState] = useSetState<{
    selectedFile: string | null;
    expandedKeys: string[];
    limit: number;
  }>({
    selectedFile: null,
    expandedKeys: [],
    limit: 200_000
  });

  const filesReq = useRequest(
    () => {
      if (!skillId) {
        return Promise.reject(new Error("no skillId"));
      }
      return api.listWorkspaceSkillFiles(skillId);
    },
    { ready: !!skillId }
  );

  const docReq = useRequest(
    () => {
      if (!state.selectedFile || !skillId) return Promise.reject(new Error("no selection"));
      return api.getWorkspaceDoc(skillId, { file: state.selectedFile, limit: state.limit });
    },
    {
      ready: !!skillId && !!state.selectedFile,
      refreshDeps: [state.selectedFile, state.limit]
    }
  );

  useEffect(() => {
    if (!skillId) return;
    setState({ selectedFile: "SKILL.md", expandedKeys: [skillId] });
  }, [setState, skillId]);

  const treeData = useMemo(() => {
    if (!filesReq.data) return [];
    return buildTreeData(filesReq.data, skillId);
  }, [filesReq.data, skillId]);

  // console.log("log------------------------", treeData);

  const fileMap = useMemo(() => {
    const m = new Map<string, WorkspaceSkillFile>();
    for (const f of filesReq.data ?? []) {
      m.set(f.path, f);
    }
    return m;
  }, [filesReq.data]);

  const handleSelect = useMemoizedFn((keys: string[]) => {
    const key = keys[0];
    if (!key || key === skillId) return;
    const relativePath = key.startsWith(`${skillId}/`) ? key.slice(skillId.length + 1) : key;
    const file = fileMap.get(relativePath);
    if (!file || file.type !== "file") return;
    setState({ selectedFile: relativePath, limit: 200_000 });
    const dir = key.split("/").slice(0, -1).join("/");
    if (dir) {
      const newKeys: string[] = [];
      let cur = dir;
      while (cur) {
        newKeys.push(cur);
        const last = cur.lastIndexOf("/");
        cur = last > 0 ? cur.slice(0, last) : "";
      }
      setState((prev) => ({ expandedKeys: [...new Set([...prev.expandedKeys, ...newKeys])] }));
    }
  });

  const handleExpand = useMemoizedFn((keys: string[]) => {
    setState({ expandedKeys: keys });
  });

  return (
    <div className=" h-full flex gap-4 flex-wrap workspace-docs---root">
      <AsyncContent
        loading={filesReq.loading}
        error={filesReq.error}
        empty={!skillId || treeData.length === 0}
        emptyTitle={!skillId ? "No skill selected" : "No files found"}
        emptyDescription={!skillId ? undefined : "This skill has no declared files."}
        spinnerSize="small"
      >
        <Tree.DirectoryTree
          rootClassName="w-64 rounded-xl bg-app-panel border border-app-border-subtle overflow-x-auto "
          blockNode
          showIcon
          classNames={{
            item: "whitespace-nowrap",
            itemTitle: "whitespace-nowrap"
          }}
          style={{ minWidth: "max-content" }}
          treeData={treeData}
          selectedKeys={state.selectedFile ? [`${skillId}/${state.selectedFile}`] : []}
          expandedKeys={state.expandedKeys}
          onSelect={(keys) => handleSelect(keys as string[])}
          onExpand={(keys) => handleExpand(keys as string[])}
          className="workspace-tree bg-transparent ml-4"
        />

        <div className="min-w-0 flex-1">
          <div className="rounded-xl bg-app-panel border border-app-border-subtle p-4 h-full flex flex-col">
            <div className="flex items-center gap-2 mb-2 shrink-0">
              <Button
                type="text"
                icon={<ArrowLeft className="h-4 w-4" />}
                onClick={() => navigate("/workspace")}
                className="text-white/70 hover:text-white"
              />
              <Typography.Text type="secondary" className="text-xs">
                {skillId}
              </Typography.Text>
            </div>
            <AsyncContent
              loading={docReq.loading}
              error={docReq.error}
              empty={!state.selectedFile}
              emptyTitle="Select a file to view"
              spinnerSize="medium"
            >
              <div className="flex flex-1 flex-col min-h-0">
                <Typography.Paragraph type="secondary" className="shrink-0 m-0 text-xs leading-relaxed">
                  {docReq.data?.path}
                </Typography.Paragraph>

                {docReq.data?.truncated && (
                  <Alert
                    className="shrink-0 mb-3 mt-2"
                    type="warning"
                    showIcon
                    title="文档过大，已截断预览"
                    classNames={{
                      title: "text-black!",
                      description: "text-black!"
                    }}
                    description={` 仅展示前 ${formatSize(state.limit)}（文件总大小 ${formatSize(docReq.data?.totalSize)}）。`}
                    action={
                      <Button size="small" type="primary" onClick={() => setState({ limit: 0 })}>
                        Load full
                      </Button>
                    }
                  />
                )}
                <div className="flex-1 min-h-0 border-t border-app-border-subtle pt-4 mt-4">
                  <div className="relative h-full rounded-xl bg-[#1e293b] border border-app-border-subtle p-4">
                    <button
                      className="absolute right-7.5 top-3 flex h-7 w-7 z-10 items-center justify-center cursor-pointer rounded-md text-white/40 transition-colors hover:bg-white/10 hover:text-white/70"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(docReq.data?.content ?? "");
                          message.success("Copied");
                        } catch {
                          message.error("Copy failed");
                        }
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <div className="absolute left-0 top-0 w-full h-full overflow-auto">
                      <pre className="whitespace-pre-wrap break-words text-xs text-white/80 ">{docReq.data?.content ?? ""}</pre>
                    </div>
                  </div>
                </div>
              </div>
            </AsyncContent>
          </div>
        </div>
      </AsyncContent>
    </div>
  );
}

function buildTreeData(files: WorkspaceSkillFile[], skillId: string): DataNode[] {
  const map: Record<string, DataNode> = {};

  const rootKey = skillId;
  map[rootKey] = {
    key: rootKey,
    title: skillId,
    isLeaf: false,
    children: []
  };

  for (const f of files) {
    const prefixedPath = `${skillId}/${f.path}`;
    const parts = prefixedPath.split("/");
    let acc = "";
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      acc = acc ? `${acc}/${part}` : part;
      const isDir = f.type === "directory" || i < parts.length - 1;
      if (!map[acc]) {
        map[acc] = {
          key: acc,
          title: part,
          isLeaf: !isDir
        };
        if (i > 0) {
          const parentAcc = parts.slice(0, i).join("/");
          const parent = map[parentAcc];
          if (parent) {
            if (!parent.children) parent.children = [];
            if (map[acc].title) {
              parent.children.push(map[acc]);
            }
          }
        }
      }
      if (isDir && !map[acc].children) {
        map[acc].children = [];
      }
    }
  }

  const sortNodes = (nodes: DataNode[]): DataNode[] =>
    nodes
      .sort((a, b) => {
        if ((a.isLeaf ?? false) !== (b.isLeaf ?? false)) return (a.isLeaf ?? false) ? 1 : -1;
        return String(a.title).localeCompare(String(b.title));
      })
      .map((n) => ({ ...n, children: n.children ? sortNodes(n.children) : undefined }));

  return [sortNodes([map[rootKey]])[0]];
}
