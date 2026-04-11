import { loadMemory, addUserContext, setDocumentSummary, type AgentMemory } from './memory';
import { loadConversation, appendMessage, clearConversation, type Conversation } from './conversations';
import { AGENT_TOOLS, type ToolResult, type ToolName } from './tools';
import { getProviderForModel, getApiKeyForProvider } from './provider-registry';
import { getPluginValue } from '../settings/store';
import type { LLMMessage, LLMTool } from './providers';

export type { ToolResult } from './tools';
export { loadConversation, clearConversation, listAllConversationKeys, clearAllConversations, type Conversation, type ConversationMessage } from './conversations';
export { loadMemory, type AgentMemory } from './memory';
export { getRegisteredModels } from './provider-registry';

export interface AgentContext {
  documentPath: string | null;
  documentContent: string;
  allDocuments?: string[];
}

export interface AgentResponse {
  text: string;
  toolCalls: ToolResult[];
  conversation: Conversation;
  error: string | null;
}

function buildSystemPrompt(memory: AgentMemory, context: AgentContext): string {
  const parts: string[] = [
    `You are an AI writing assistant inside rorschach.md, a PRD (Product Requirements Document) editor. You help users write, edit, and improve their product documents.`,
    `You have tools to directly modify the document — use them when the user asks you to write, add, edit, or change content. Don't just suggest changes, make them.`,
    `When generating PRD content, use proper markdown formatting with headings, bullet points, and clear structure.`,
    `Be concise in conversation but thorough when generating document content.`
  ];

  if (memory.userContext.length > 0) {
    parts.push(`\nThings you remember about this user:\n${memory.userContext.map((c) => `- ${c}`).join('\n')}`);
  }

  if (context.documentPath) {
    const summary = memory.documentSummaries[context.documentPath];
    if (summary) {
      parts.push(`\nPrevious summary of this document: ${summary}`);
    }
  }

  if (Object.keys(memory.preferences).length > 0) {
    parts.push(`\nUser preferences:\n${Object.entries(memory.preferences).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`);
  }

  return parts.join('\n');
}

function buildMessages(conversation: Conversation, context: AgentContext, userMessage: string): LLMMessage[] {
  const messages: LLMMessage[] = [];

  const recentMessages = conversation.messages.slice(-20);
  for (const msg of recentMessages) {
    messages.push({ role: msg.role, content: msg.content });
  }

  const contextPrefix = conversation.messages.length === 0
    ? `Here is the current document I'm working on:\n\n---\n${context.documentContent}\n---\n\n`
    : '';

  messages.push({
    role: 'user',
    content: `${contextPrefix}${userMessage}`
  });

  return messages;
}

export async function sendMessage(
  userMessage: string,
  context: AgentContext
): Promise<AgentResponse> {
  const selectedModel = getPluginValue('ai-assistant', 'selectedModel') || 'claude-sonnet-4-20250514';
  const match = getProviderForModel(selectedModel);

  if (!match) {
    return {
      text: `Unknown model: ${selectedModel}. Check your settings.`,
      toolCalls: [],
      conversation: loadConversation(context.documentPath),
      error: 'unknown_model'
    };
  }

  const { provider, model } = match;
  const apiKey = getApiKeyForProvider(model.providerId);

  if (model.providerId !== 'ollama' && !apiKey) {
    return {
      text: `No API key configured for ${provider.name}. Add it in Settings.`,
      toolCalls: [],
      conversation: loadConversation(context.documentPath),
      error: 'no_api_key'
    };
  }

  const memory = loadMemory();
  let conversation = loadConversation(context.documentPath);
  conversation = appendMessage(conversation, 'user', userMessage);

  // Convert tools to provider-agnostic format
  const tools: LLMTool[] = AGENT_TOOLS.map((t) => ({
    name: t.name,
    description: t.description ?? '',
    input_schema: t.input_schema as Record<string, unknown>
  }));

  try {
    const response = await provider.sendMessage({
      apiKey,
      model: selectedModel,
      system: buildSystemPrompt(memory, context),
      messages: buildMessages(conversation, context, userMessage),
      tools,
      maxTokens: 4096
    });

    const toolCalls: ToolResult[] = response.toolCalls.map((tc) => ({
      toolName: tc.name as ToolName,
      input: tc.input
    }));

    // Process memory-related tool calls
    let currentMemory = memory;
    for (const call of toolCalls) {
      if (call.toolName === 'remember_context') {
        currentMemory = addUserContext(currentMemory, call.input.context);
      }
    }

    const hasDocEdit = toolCalls.some((c) =>
      c.toolName === 'replace_document' || c.toolName === 'insert_section'
    );
    if (hasDocEdit && context.documentPath) {
      setDocumentSummary(currentMemory, context.documentPath, `Last edited via AI: ${userMessage.slice(0, 100)}`);
    }

    const responseText = response.text || (toolCalls.length > 0 ? 'Done.' : 'No response.');
    conversation = appendMessage(conversation, 'assistant', responseText);

    return {
      text: responseText,
      toolCalls,
      conversation,
      error: null
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      text: '',
      toolCalls: [],
      conversation,
      error: errorMessage
    };
  }
}

export function resetConversation(documentPath: string | null): Conversation {
  return clearConversation(documentPath);
}
