import { Spin } from "antd";
import type { ReactNode } from "react";

import { ApiErrorAlert } from "../api-error-alert";
import { EmptyState } from "../empty-state";

type Props = {
  loading?: boolean;
  error?: Error | null;
  empty?: boolean;
  emptyTitle: string;
  emptyDescription?: string;
  children: ReactNode;
  spinnerSize?: "small" | "medium" | "middle" | "large";
};

export function AsyncContent({ loading, error, empty, emptyTitle, emptyDescription, children, spinnerSize = "medium" }: Props) {
  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Spin size={spinnerSize} />
      </div>
    );
  }

  if (error) {
    return <ApiErrorAlert error={error} message="Load failed" />;
  }

  if (empty) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return <>{children}</>;
}
