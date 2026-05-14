import type { ReactNode } from "react";
import { Button, Empty, Typography } from "antd";
import type { LucideIcon } from "lucide-react";

type Props = {
  icon?: LucideIcon;
  title?: string;
  description?: ReactNode;
  actionText?: string;
  onAction?: () => void;
  className?: string;
};

export function EmptyState({ icon: Icon, title, description, actionText, onAction, className }: Props) {
  if (Icon || actionText) {
    return (
      <div className={`flex flex-col items-center justify-center py-16 text-center ${className ?? ""}`}>
        {Icon && <Icon className="mb-4 h-12 w-12 text-white/20" />}
        <h3 className="m-0 text-base font-medium text-white/80">{title}</h3>
        {description && <p className="mt-1 max-w-sm text-sm text-white/40">{description}</p>}
        {actionText && onAction && (
          <Button type="primary" className="mt-4" onClick={onAction}>
            {actionText}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className={className ?? "py-10"}>
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <div className="text-center">
            {title ? <Typography.Text strong>{title}</Typography.Text> : null}
            {description ? <div className={title ? "mt-1 text-xs text-white/60" : "text-xs text-white/60"}>{description}</div> : null}
          </div>
        }
      />
    </div>
  );
}
