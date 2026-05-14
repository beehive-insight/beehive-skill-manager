import { Button, Result, Space, Typography } from "antd";
import type { ReactNode } from "react";
import { Component } from "react";

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown | null }> {
  state: { error: unknown | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="p-6">
          <Result
            status="error"
            title="页面渲染失败"
            subTitle={
              <Typography.Text type="secondary">
                请刷新页面重试；如果可复现，建议把浏览器控制台错误信息一并反馈。
              </Typography.Text>
            }
            extra={
              <Space>
                <Button type="primary" onClick={() => window.location.reload()}>
                  Reload
                </Button>
                <Button href="/projects">Projects</Button>
              </Space>
            }
          />
        </div>
      );
    }
    return this.props.children;
  }
}
