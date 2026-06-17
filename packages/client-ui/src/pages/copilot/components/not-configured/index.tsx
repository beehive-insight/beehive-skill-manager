import { AlertTriangle } from "lucide-react";
import { Button } from "antd";

interface NotConfiguredProps {
  onOpenConfig: () => void;
}

export function NotConfigured({ onOpenConfig }: NotConfiguredProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <div className="rounded-xl border border-app-border bg-app-panel p-8 text-center">
        <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-amber-400" />
        <h2 className="mb-2 text-xl font-bold text-white">AI 模型未配置</h2>
        <p className="mb-4 text-white/70">请先配置 AI 模型才能使用 Copilot 功能</p>
        <Button type="primary" onClick={onOpenConfig}>
          去配置
        </Button>
      </div>
    </div>
  );
}
