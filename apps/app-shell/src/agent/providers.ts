/**
 * LLM type definitions and re-exports from the provider registry.
 *
 * Provider implementations live in ./providers/<name>.ts
 * Registration and lookup live in ./provider-registry.ts
 */

export interface LLMMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LLMTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface LLMToolCall {
  name: string;
  input: Record<string, string>;
}

export interface LLMResponse {
  text: string;
  toolCalls: LLMToolCall[];
}

export interface LLMProvider {
  id: string;
  name: string;
  sendMessage(options: {
    apiKey: string;
    model: string;
    system: string;
    messages: LLMMessage[];
    tools?: LLMTool[];
    maxTokens?: number;
  }): Promise<LLMResponse>;
}

export interface ModelOption {
  id: string;
  label: string;
  providerId: string;
}

// Re-export registry functions for backward compatibility
export {
  getProvider,
  getProviderForModel,
  getRegisteredModels,
  getApiKeyForProvider,
  getProviderSetting
} from './provider-registry';

/** @deprecated Use getRegisteredModels() instead */
export const MODEL_OPTIONS: ModelOption[] = [];
