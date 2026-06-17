import { AlertTriangle, CheckCircle, Loader2, Play } from "lucide-react";
import { Button } from "antd";

export interface ActionItem {
  id: string;
  label: string;
  actionType: string;
  payload: Record<string, unknown>;
  requiresConfirm: boolean;
  isResolution?: boolean;
  options?: string[] | Array<{ label: string; value: string }>;
}

interface ActionCardProps {
  action: ActionItem;
  onExecute: (action: ActionItem, value?: string) => void;
  processing?: boolean;
}

export function ActionCard({ action, onExecute, processing }: ActionCardProps) {
  const isDanger = action.requiresConfirm;
  const isResolution = action.isResolution;
  const isClarification = action.actionType === "request_clarification";

  return (
    <div
      className={`rounded-xl border p-4 backdrop-blur-xl transition-all duration-200 ${
        isDanger
          ? "border-red-500/30 bg-red-500/10"
          : isResolution
            ? "border-amber-500/30 bg-amber-500/10"
            : isClarification
              ? "border-sky-500/30 bg-sky-500/10"
              : "border-app-border bg-app-panel"
      } ${processing ? "opacity-60" : "hover:bg-opacity-80"}`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          {isDanger && <AlertTriangle className="h-5 w-5 text-red-400" />}
          {isResolution && !isDanger && <AlertTriangle className="h-5 w-5 text-amber-400" />}
          {isClarification && <AlertTriangle className="h-5 w-5 text-sky-400" />}
          {!isDanger && !isResolution && !isClarification && <CheckCircle className="h-5 w-5 text-green-400" />}
          <div className="flex-1">
            <div className="font-medium text-white">{action.label}</div>
            <div className="text-xs text-white/50">{action.actionType}</div>
          </div>
          {!isClarification && (
            <Button
              type="primary"
              icon={processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              onClick={() => onExecute(action)}
              disabled={processing}
              style={{
                background: isDanger ? "linear-gradient(to right, #ef4444, #dc2626)" : undefined
              }}
            >
              {processing ? "执行中..." : "执行"}
            </Button>
          )}
        </div>

        {isClarification && action.options && action.options.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {action.options.map((opt) => {
              const label = typeof opt === "string" ? opt : opt.label;
              const value = typeof opt === "string" ? opt : opt.value;
              return (
                <Button
                  key={value}
                  size="small"
                  className="!border-white/10 !bg-white/5 !text-white/80 hover:!border-sky-500/50 hover:!bg-sky-500/20 hover:!text-white"
                  onClick={() => onExecute(action, value)}
                  disabled={processing}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
