import { Sender } from "@ant-design/x";

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onCancel?: () => void;
  loading: boolean;
}

export function ChatInput({ value, onChange, onSubmit, onCancel, loading }: ChatInputProps) {
  return (
    <Sender
      value={value}
      onChange={onChange}
      onSubmit={onSubmit}
      onCancel={onCancel}
      loading={loading}
      placeholder="输入你的问题或指令..."
      className="bg-app-panel"
    />
  );
}
