const MEMORY_KEY = 'rorschach.agent-memory.v1';

export interface AgentMemory {
  userContext: string[];
  documentSummaries: Record<string, string>;
  preferences: Record<string, string>;
  lastUpdated: number;
}

export function loadMemory(): AgentMemory {
  if (typeof window === 'undefined') return emptyMemory();
  try {
    const raw = window.localStorage.getItem(MEMORY_KEY);
    if (!raw) return emptyMemory();
    return JSON.parse(raw) as AgentMemory;
  } catch {
    return emptyMemory();
  }
}

export function saveMemory(memory: AgentMemory): void {
  if (typeof window === 'undefined') return;
  memory.lastUpdated = Date.now();
  window.localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
}

export function addUserContext(memory: AgentMemory, context: string): AgentMemory {
  const next = { ...memory, userContext: [...memory.userContext, context].slice(-20) };
  saveMemory(next);
  return next;
}

export function setDocumentSummary(memory: AgentMemory, docPath: string, summary: string): AgentMemory {
  const next = { ...memory, documentSummaries: { ...memory.documentSummaries, [docPath]: summary } };
  saveMemory(next);
  return next;
}

export function setPreference(memory: AgentMemory, key: string, value: string): AgentMemory {
  const next = { ...memory, preferences: { ...memory.preferences, [key]: value } };
  saveMemory(next);
  return next;
}

function emptyMemory(): AgentMemory {
  return {
    userContext: [],
    documentSummaries: {},
    preferences: {},
    lastUpdated: Date.now()
  };
}
