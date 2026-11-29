import type { CoachAttentionItem } from "@/features/messages/types";

export interface AttentionDrawerProps {
  items: CoachAttentionItem[];
  visible: boolean;
  onClose: () => void;
  /** Drafts the coach prompt into this chat's composer (the backup). */
  onAskHere: (prompt: string) => void;
}
