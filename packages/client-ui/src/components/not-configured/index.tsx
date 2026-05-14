import { Alert, Button, Typography } from "antd";
import { RefreshCw, Settings, Terminal } from "lucide-react";

type Props = {
  onRetry: () => void;
  loading?: boolean;
};

export function NotConfigured({ onRetry, loading }: Props) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="w-full max-w-lg">
        <div className="mb-6 text-center">
          <Settings className="mx-auto mb-4 h-16 w-16 text-white/20" />
          <Typography.Title level={3} className="!mb-2 !text-white/90">
            Beehive Skill Manager 尚未配置
          </Typography.Title>
          <Typography.Text className="!text-white/50">
            未检测到有效的 workspace 配置，请先完成初始化。
          </Typography.Text>
        </div>

        <Alert
          type="warning"
          showIcon
          message="workspace.dir 缺失"
          description={
            <div className="text-xs leading-relaxed text-white/60">
              所有页面功能依赖 workspace 配置（workspace.dir），当前未设置。请通过以下方式之一进行配置：
            </div>
          }
          className="mb-4 !border-amber-500/30 !bg-amber-500/10"
        />

        <div className="space-y-3">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.04] p-4">
            <div className="mb-2 flex items-center gap-2">
              <Terminal className="h-4 w-4 text-indigo-400" />
              <Typography.Text strong className="!text-white/80">
                方式一：使用 CLI 初始化
              </Typography.Text>
            </div>
            <Typography.Text className="!text-white/50 text-xs">
              在终端中运行以下命令，按提示完成配置：
            </Typography.Text>
            <div className="mt-2 rounded-md bg-black/40 px-3 py-2 font-mono text-sm text-indigo-300">
              npx beehive-skill init
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-white/[0.04] p-4">
            <div className="mb-2 flex items-center gap-2">
              <Settings className="h-4 w-4 text-indigo-400" />
              <Typography.Text strong className="!text-white/80">
                方式二：手动创建配置文件
              </Typography.Text>
            </div>
            <Typography.Text className="!text-white/50 text-xs">
              在用户目录下创建 {".beehive-skill-config.yaml"}，写入：
            </Typography.Text>
            <div className="mt-2 rounded-md bg-black/40 px-3 py-2 font-mono text-sm text-indigo-300">
              {`workspace:\n  dir: "E:\\\\path\\\\to\\\\your\\\\skills-workspace"`}
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-white/[0.04] p-4">
            <div className="mb-2 flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-indigo-400" />
              <Typography.Text strong className="!text-white/80">
                方式三：配置环境变量
              </Typography.Text>
            </div>
            <Typography.Text className="!text-white/50 text-xs">
              设置环境变量 <code className="text-indigo-300">BEEHIVESKILLS_WORKSPACE_DIR</code> 指向你的 workspace 目录。
            </Typography.Text>
          </div>
        </div>

        <div className="mt-6 flex justify-center gap-3">
          <Button type="primary" icon={<RefreshCw className="h-4 w-4" />} onClick={onRetry} loading={loading}>
            重新检查
          </Button>
        </div>

        <Typography.Text className="mt-4 block text-center !text-white/30 text-xs">
          完成配置后，请重启本地服务并点击"重新检查"。
        </Typography.Text>
      </div>
    </div>
  );
}
