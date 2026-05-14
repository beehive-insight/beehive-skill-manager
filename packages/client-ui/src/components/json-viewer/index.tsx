import { Button, message } from "antd";
import { Copy } from "lucide-react";
import { useMemo } from "react";

function toJsonText(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function JsonViewer(props: { value: unknown; className?: string; copy?: boolean }) {
  const text = useMemo(() => toJsonText(props.value), [props.value]);
  return (
    <div className={props.className}>
      {props.copy === false ? null : (
        <div className="mb-2 flex justify-end">
          <Button
            size="small"
            icon={<Copy size={14} />}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                message.success("Copied");
              } catch {
                message.error("Copy failed");
              }
            }}
          >
            Copy
          </Button>
        </div>
      )}
      <pre className="whitespace-pre-wrap break-words text-xs text-white/80">{text}</pre>
    </div>
  );
}
