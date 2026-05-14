import { cx } from "@/utils/cx";
import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  className?: string;
  enableHover?: boolean;
};

export function GlassCard({ children, className = "", enableHover = true }: Props) {
  return (
    <div
      className={cx(
        {
          "relative rounded-xl bg-app-panel backdrop-blur-xl border border-app-border-subtle p-5 ": true,
          "transition-all duration-200 hover:-translate-y-0.5 hover:bg-app-panel-hover hover:shadow-[0_8px_32px_rgba(99,102,241,0.12)]": enableHover
        },
        className
      )}
    >
      {children}
    </div>
  );
}
