import { useMemo, useRef } from "react";
import { useSize } from "ahooks";
import { Table } from "antd";
import type { TableProps } from "antd";

import { cx } from "@/utils/cx";

const HEADER_HEIGHT: Record<string, number> = {
  small: 39,
  middle: 47,
  large: 55
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ScrollTableProps<RecordType = any> extends Omit<TableProps<RecordType>, "scroll"> {
  minScrollY?: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ScrollTable<RecordType extends object = any>({ size = "small", minScrollY = 200, ...rest }: ScrollTableProps<RecordType>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const containerSize = useSize(containerRef);

  const scrollY = useMemo(() => {
    if (!containerSize?.height) return undefined;
    const headerH = HEADER_HEIGHT[size ?? "small"] ?? HEADER_HEIGHT.large;
    const y = containerSize.height - headerH;
    return y < minScrollY ? minScrollY : Math.floor(y);
  }, [containerSize?.height, size, minScrollY]);

  const ready = scrollY !== undefined;

  return (
    <div ref={containerRef} className="h-full">
      <div className={cx({ "opacity-0": !ready, "transition-opacity duration-200": ready })}>
        <Table<RecordType> {...rest} size={size} scroll={{ y: scrollY }} />
      </div>
    </div>
  );
}
