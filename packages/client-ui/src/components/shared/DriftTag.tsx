import { AlertTriangle, CheckCircle2, Minus, XCircle } from "lucide-react";
import type { ReactNode } from "react";

type DriftStatus = "clean" | "modified" | "conflict" | "unknown";

type Props = {
  status: DriftStatus;
  label?: ReactNode;
};

const config: Record<DriftStatus, { icon: typeof CheckCircle2; color: string }> = {
  clean: { icon: CheckCircle2, color: "text-[#34d399]" },
  modified: { icon: AlertTriangle, color: "text-[#fbbf24]" },
  conflict: { icon: XCircle, color: "text-[#f87171]" },
  unknown: { icon: Minus, color: "text-white/40" },
};

export function DriftTag({ status, label }: Props) {
  const { icon: Icon, color } = config[status];
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium bg-white/10 text-white/80">
      <Icon className={`h-3.5 w-3.5 ${color}`} />
      {label ?? status}
    </span>
  );
}
