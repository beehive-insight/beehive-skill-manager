import { Alert } from "antd";

import { getErrorMessage } from "../../services/api";

export function ApiErrorAlert(props: { error: unknown; message?: string; className?: string }) {
  if (!props.error) return null;
  return (
    <Alert
      className={props.className ?? "mb-3"}
      type="error"
      showIcon
      title={props.message ?? "Request failed"}
      description={getErrorMessage(props.error)}
    />
  );
}
