import type { ChatHistoryTurn } from "./api";

import type { ExternalSource, KnowledgeSource } from "./types";

const PREFIX = "nexora_kb_chat_v1:";

export type StoredChatTurn = ChatHistoryTurn & {
  id: string;
  sources?: KnowledgeSource[];
  externalSources?: ExternalSource[];
  webSearch?: boolean;
  confidence?: "high" | "medium" | "low" | "none";
  mode?: "knowledge" | "general";
};

function keyFor(companyId: string): string {
  return `${PREFIX}${companyId || "local"}`;
}

export function loadConversation(companyId: string): StoredChatTurn[] {
  try {
    const raw = sessionStorage.getItem(keyFor(companyId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredChatTurn[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveConversation(companyId: string, turns: StoredChatTurn[]): void {
  try {
    sessionStorage.setItem(keyFor(companyId), JSON.stringify(turns.slice(-40)));
  } catch {
    // quota / private mode — ignore
  }
}

export function clearConversation(companyId: string): void {
  try {
    sessionStorage.removeItem(keyFor(companyId));
  } catch {
    // ignore
  }
}

export function toHistory(turns: StoredChatTurn[]): ChatHistoryTurn[] {
  return turns.map((t) => ({ role: t.role, text: t.text }));
}
