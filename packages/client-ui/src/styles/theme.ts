import type { ThemeConfig } from "antd";

export const appTheme: ThemeConfig = {
  token: {
    colorBgBase: "#111318",
    colorBgContainer: "rgba(255, 255, 255, 0.08)",
    colorBgElevated: "rgba(30, 32, 40, 0.95)",
    colorBorder: "rgba(255, 255, 255, 0.12)",
    colorBorderSecondary: "rgba(255, 255, 255, 0.06)",
    colorText: "rgba(255, 255, 255, 0.9)",
    colorTextSecondary: "rgba(255, 255, 255, 0.65)",
    colorSuccess: "#34d399",
    colorWarning: "#fbbf24",
    colorError: "#f87171",
    colorPrimary: "#6366f1",
    colorTextDescription: "rgba(255, 255, 255, 1)",
    colorTextPlaceholder: "rgba(255, 255, 255, 0.35)",
    borderRadius: 12,
    fontFamily: '"Inter", system-ui, sans-serif'
  },
  components: {
    Card: {
      paddingLG: 20
    },
    Table: {
      headerBg: "rgba(255, 255, 255, 0.04)",
      rowHoverBg: "rgba(255, 255, 255, 0.06)",
      rowSelectedBg: "rgba(99, 102, 241, 0.15)",
      rowSelectedHoverBg: "rgba(99, 102, 241, 0.25)"
    },
    Button: {
      controlHeight: 36,
      borderRadius: 8
    },
    Layout: {
      headerBg: "rgba(255, 255, 255, 0.04)",
      headerHeight: 85,
      headerPadding: 20
    },
    Tooltip: {
      maxWidth: 500
    }
  }
};
