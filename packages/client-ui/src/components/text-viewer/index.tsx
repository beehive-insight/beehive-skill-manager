import { Button, message } from "antd";
import { Copy } from "lucide-react";
import { useMemo } from "react";

export function TextViewer(props: { text: string; className?: string; copy?: boolean }) {
  const text = useMemo(() => props.text ?? "", [props.text]);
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
