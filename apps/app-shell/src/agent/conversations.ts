const CONVERSATIONS_KEY = 'rorschach.agent-conversations.v1';

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

export interface Conversation {
  id: string;
  documentPath: string | null;
  messages: ConversationMessage[];
  createdAt: number;
}

export function loadConversation(documentPath: string | null): Conversation {
  if (typeof window === 'undefined') return newConversation(documentPath);
  try {
    const raw = window.localStorage.getItem(conversationKey(documentPath));
    if (!raw) return newConversation(documentPath);
    return JSON.parse(raw) as Conversation;
  } catch {
    return newConversation(documentPath);
  }
}

export function saveConversation(conversation: Conversation): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(conversationKey(conversation.documentPath), JSON.stringify(conversation));
}

export function appendMessage(conversation: Conversation, role: 'user' | 'assistant', content: string): Conversation {
  const next: Conversation = {
    ...conversation,
    messages: [
      ...conversation.messages,
      { role, content, timestamp: Date.now() }
    ]
  };
  saveConversation(next);
  return next;
}

export function clearConversation(documentPath: string | null): Conversation {
  const fresh = newConversation(documentPath);
  saveConversation(fresh);
  return fresh;
}

export function listAllConversationKeys(): string[] {
  if (typeof window === 'undefined') return [];
  const keys: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(CONVERSATIONS_KEY + ':')) {
      keys.push(key.replace(CONVERSATIONS_KEY + ':', ''));
    }
  }
  return keys;
}

export function clearAllConversations(): void {
  if (typeof window === 'undefined') return;
  const toRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(CONVERSATIONS_KEY + ':')) {
      toRemove.push(key);
    }
  }
  toRemove.forEach((k) => window.localStorage.removeItem(k));
}

function conversationKey(documentPath: string | null): string {
  return `${CONVERSATIONS_KEY}:${documentPath ?? '__global__'}`;
}

function newConversation(documentPath: string | null): Conversation {
  return {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    documentPath,
    messages: [],
    createdAt: Date.now()
  };
}
