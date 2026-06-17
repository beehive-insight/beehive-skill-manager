import { Alert, Button, Input, Modal, Select, Space, Spin, Typography } from "antd";
import { useMemoizedFn, useRequest, useSetState } from "ahooks";
import { useEffect, useState } from "react";

import { api, getErrorMessage } from "@/services/api";
import type { AIConfig } from "@/stores/copilotStore";

interface ConfigState {
  provider: AIConfig["provider"];
  baseURL: string;
  apiKey: string;
  modelName: string;
}

/** 测试按钮的就地反馈（受控：每次新测试覆盖） */
type TestFeedback =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "ok"; latencyMs: number; message: string }
  | { kind: "fail"; latencyMs: number; message: string };

interface AiConfigModalProps {
  open: boolean;
  onCancel: () => void;
  onSave: (config: AIConfig) => void | Promise<void>;
}

export function AiConfigModal({ open, onCancel, onSave }: AiConfigModalProps) {
  const [form, setForm] = useSetState<ConfigState>({
    provider: "openai",
    baseURL: "",
    apiKey: "",
    modelName: "gpt-4o"
  });
  /** 当前打开会话时，服务端是否已配置 apiKey（用于"未输入新 key"时是否提交） */
  const [hadApiKeyOnLoad, setHadApiKeyOnLoad] = useState(false);
  /** 服务端返回的遮罩（仅展示用） */
  const [maskedOnLoad, setMaskedOnLoad] = useState<string | undefined>(undefined);
  /** 测试反馈 */
  const [test, setTest] = useState<TestFeedback>({ kind: "idle" });
  /** 保存是否在执行（用于禁用底部按钮，避免重复点击） */
  const [saving, setSaving] = useState(false);

  // 每次弹窗打开（open 从 false → true）重新拉服务端配置
  const { loading: loadingConfig, run: runLoadConfig } = useRequest(
    async () => {
      const config = await api.getAIConfig();
      setForm({
        provider: config.provider,
        baseURL: config.baseURL ?? "",
        // ⚠️ 关键（L4 P1）：服务端不再回传 raw apiKey；这里永远置空，
        //    用户如想"覆盖 key"必须显式输入，hasApiKey/masked 仅用于展示。
        apiKey: "",
        modelName: config.modelName
      });
      setHadApiKeyOnLoad(Boolean(config.hasApiKey));
      setMaskedOnLoad(config.apiKeyMasked);
      setTest({ kind: "idle" });
    },
    { manual: true }
  );

  useEffect(() => {
    if (open) {
      void runLoadConfig();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSave = useMemoizedFn(async () => {
    setSaving(true);
    try {
      // Patch 语义（L4 P1 三态）：
      //   - form.apiKey 为空 且 加载时已有 key → 不提交 apiKey（保留原值）
      //   - form.apiKey 为空 且 加载时无 key   → 不提交 apiKey（保持未配置）
      //   - form.apiKey 非空                    → 提交 apiKey（覆盖）
      // 其他字段缺失时服务端会用旧值兜底；为了显式，仍提交 form 中的当前值。
      const apiKeyPayload: string | undefined = form.apiKey.length > 0 ? form.apiKey : undefined;
      const shouldSendApiKey = form.apiKey.length > 0 || !hadApiKeyOnLoad;
      await onSave({
        provider: form.provider,
        baseURL: form.baseURL || undefined,
        apiKey: shouldSendApiKey ? apiKeyPayload : undefined,
        modelName: form.modelName
      });
    } finally {
      setSaving(false);
    }
  });

  /** "校验模型"：只读 server-side 当前生效配置，调 POST /api/ai/model-validate（无 body）。 */
  const handleTest = useMemoizedFn(async () => {
    setTest({ kind: "running" });
    try {
      const res = await api.validateAIModel();
      if (res.ok) {
        setTest({ kind: "ok", latencyMs: res.latencyMs, message: res.message });
      } else {
        setTest({ kind: "fail", latencyMs: res.latencyMs, message: res.message });
      }
    } catch (err) {
      setTest({ kind: "fail", latencyMs: 0, message: getErrorMessage(err) });
    }
  });

  return (
    <Modal
      title="AI 模型配置"
      open={open}
      onCancel={onCancel}
      confirmLoading={saving}
      footer={[
        <Button key="cancel" onClick={onCancel} disabled={saving}>
          取消
        </Button>,
        <Button key="test" onClick={handleTest} loading={test.kind === "running"} disabled={saving || loadingConfig}>
          测试模型
        </Button>,
        <Button key="save" type="primary" onClick={handleSave} loading={saving} disabled={loadingConfig}>
          保存
        </Button>
      ]}
      destroyOnHidden
    >
      <div className="flex flex-col gap-4 py-4">
        <div>
          <label className="mb-1 block text-sm text-white/70">Provider</label>
          <Select
            value={form.provider}
            onChange={(provider) => setForm({ provider })}
            className="w-full"
            options={[
              { value: "openai", label: "OpenAI" },
              { value: "openrouter", label: "OpenRouter" },
              { value: "ollama", label: "Ollama" },
              { value: "deepseek", label: "DeepSeek" }
            ]}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm text-white/70">Base URL</label>
          <Input value={form.baseURL} onChange={(event) => setForm({ baseURL: event.target.value })} placeholder="https://api.openai.com/v1" />
        </div>
        <div>
          <label className="mb-1 block text-sm text-white/70">
            API Key
            {hadApiKeyOnLoad && (
              <Typography.Text type="secondary" className="ml-2 text-xs">
                当前已配置{maskedOnLoad ? `：${maskedOnLoad}` : ""}（留空保存将保留原 key，输入新值则覆盖）
              </Typography.Text>
            )}
          </label>
          <Input.Password
            value={form.apiKey}
            onChange={(event) => setForm({ apiKey: event.target.value })}
            placeholder={hadApiKeyOnLoad ? "留空保留原 key；输入新值覆盖" : "sk-..."}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm text-white/70">Model</label>
          <Input value={form.modelName} onChange={(event) => setForm({ modelName: event.target.value })} placeholder="gpt-4o" />
        </div>
        {test.kind !== "idle" && (
          <Alert
            type={test.kind === "running" ? "info" : test.kind === "ok" ? "success" : "error"}
            showIcon
            message={
              test.kind === "running" ? (
                <Space>
                  <Spin size="small" /> 正在测试…
                </Space>
              ) : test.kind === "ok" ? (
                <span>
                  连通正常 · {test.latencyMs} ms
                  {test.message && test.message !== "ok" ? <span className="ml-2 opacity-70">· {test.message}</span> : null}
                </span>
              ) : (
                <span>
                  连通失败 · {test.latencyMs > 0 ? `${test.latencyMs} ms` : "未连上"}
                  <span className="ml-2 opacity-70">{test.message}</span>
                </span>
              )
            }
          />
        )}
      </div>
    </Modal>
  );
}
