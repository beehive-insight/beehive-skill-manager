import { List, LayoutGrid, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "antd";
import { cx } from "@/utils/cx";

type ViewMode = "card" | "list";

type Props = {
  viewMode: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onRefresh?: () => void;
  searchSlot?: ReactNode;
  extra?: ReactNode;
};

const buttonBaseClass = "rounded-md p-1.5 transition-colors cursor-pointer";

export function ViewToolbar({ viewMode, onViewModeChange, onRefresh, searchSlot, extra }: Props) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        {onViewModeChange && (
          <div className="flex items-center rounded-lg bg-white/10 p-0.5">
            <button
              onClick={() => onViewModeChange("card")}
              className={cx(buttonBaseClass, {
                "bg-white/15 text-white": viewMode === "card",
                "text-white/40 hover:text-white/70": viewMode !== "card"
              })}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              onClick={() => onViewModeChange("list")}
              className={cx(buttonBaseClass, {
                "bg-white/15 text-white": viewMode === "list",
                "text-white/40 hover:text-white/70": viewMode !== "list"
              })}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        )}
        {searchSlot}
      </div>
      <div className="flex items-center gap-2">
        {extra}
        {onRefresh && <Button type="text" icon={<RefreshCw className="h-4 w-4" />} onClick={onRefresh} />}
      </div>
    </div>
  );
}
