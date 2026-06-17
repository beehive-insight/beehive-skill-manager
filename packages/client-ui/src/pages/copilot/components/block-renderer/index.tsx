import { ActionCard, type ActionItem } from "../action-card";

interface BlockRendererProps {
  blocks: ActionItem[];
  processingId: string | null;
  onExecuteAction: (action: ActionItem) => void;
}

export function BlockRenderer({ blocks, processingId, onExecuteAction }: BlockRendererProps) {
  if (blocks.length === 0) return null;

  return (
    <div className="mt-4 flex flex-col gap-3">
      {blocks.map((block) => (
        <ActionCard key={block.id} action={block} onExecute={onExecuteAction} processing={processingId === block.id} />
      ))}
    </div>
  );
}
