import { App as AntdApp, ConfigProvider, message, notification } from "antd";
import type { ReactNode } from "react";

import { appTheme } from "../../styles/theme";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  configured = true;
  message.config({ maxCount: 3, duration: 2 });
  notification.config({ maxCount: 3, placement: "topRight", duration: 4 });
}

export function AppProvider(props: { children: ReactNode }) {
  ensureConfigured();
  return (
    <ConfigProvider theme={appTheme}>
      <AntdApp>{props.children}</AntdApp>
    </ConfigProvider>
  );
}
