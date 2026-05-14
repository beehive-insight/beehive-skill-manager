import type { ReactNode } from "react";

import { Tabs } from "antd";
import type { TabsProps } from "antd";

type Props = {
  title: string;
  subtitle?: string;
  tabs?: TabsProps["items"];
  activeTab?: string;
  onTabChange?: (key: string) => void;
  extra?: ReactNode;
};

export function PageHeader({ title, subtitle, tabs, activeTab, onTabChange, extra }: Props) {
  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <h1 className="m-0 text-xl font-semibold tracking-tight text-white/90">{title}</h1>
            {subtitle && <p className="mt-0.5 text-sm text-white/50 m-0">{subtitle}</p>}
          </div>
        </div>
        {extra && <div className="flex items-center gap-2 shrink-0">{extra}</div>}
      </div>
      {tabs && <Tabs className="mt-4" size="small" activeKey={activeTab} items={tabs} onChange={onTabChange} />}
    </div>
  );
}
