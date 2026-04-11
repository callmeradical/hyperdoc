/**
 * Plugin system for LLM providers.
 * Each provider plugin registers its models and settings.
 */

import { registerSetting } from '../settings/registry';
import type { LLMProvider, ModelOption, LLMToolCall, LLMMessage } from './providers';
import { loadLLMConfig, saveLLMConfig } from './providers';

// Provider registry
const providers: Record<string, LLMProvider> = {};
const modelOptions: ModelOption[] = [];

export function registerProvider(provider: LLMProvider, models: ModelOption[], settingsConfig?: {
  apiKeyField?: { label: string; placeholder: string; configKey: string };
  baseUrlField?: { label: string; placeholder: string; configKey: string; description?: string };
}): void {
  providers[provider.id] = provider;
  for (const model of models) {
    if (!modelOptions.find((m) => m.id === model.id)) {
      modelOptions.push(model);
    }
  }

  // Auto-register settings for this provider
  if (settingsConfig?.apiKeyField) {
    const { label, placeholder, configKey } = settingsConfig.apiKeyField;
    registerSetting({
      id: `ai.${provider.id}.apiKey`,
      label,
      description: `Required for ${provider.name} models`,
      category: 'ai',
      type: 'password',
      placeholder,
      getValue: () => (loadLLMConfig() as unknown as Record<string, string>)[configKey] ?? '',
      setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), [configKey]: v } as ReturnType<typeof loadLLMConfig>)
    });
  }

  if (settingsConfig?.baseUrlField) {
    const { label, placeholder, configKey, description } = settingsConfig.baseUrlField;
    registerSetting({
      id: `ai.${provider.id}.baseUrl`,
      label,
      description: description ?? `Base URL for ${provider.name}`,
      category: 'ai',
      type: 'text',
      placeholder,
      getValue: () => (loadLLMConfig() as unknown as Record<string, string>)[configKey] ?? placeholder,
      setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), [configKey]: v } as ReturnType<typeof loadLLMConfig>)
    });
  }
}

export function getRegisteredProvider(providerId: string): LLMProvider | null {
  return providers[providerId] ?? null;
}

export function getRegisteredModels(): ModelOption[] {
  return [...modelOptions];
}

// ── Built-in provider plugins ──

export function loadBuiltinProviders(): void {
  // Anthropic
  registerProvider(
    {
      id: 'anthropic',
      name: 'Anthropic',
      async sendMessage({ apiKey, model, system, messages, tools, maxTokens = 4096 }) {
        const body: Record<string, unknown> = {
          model, max_tokens: maxTokens, system,
          messages: messages.map((m: LLMMessage) => ({ role: m.role, content: m.content }))
        };
        if (tools?.length) body.tools = tools;

        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`Anthropic (${res.status}): ${(await res.text()).slice(0, 200)}`);
        const data = await res.json();
        return {
          text: (data.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('\n\n'),
          toolCalls: (data.content ?? []).filter((b: { type: string }) => b.type === 'tool_use').map((b: { name: string; input: Record<string, string> }) => ({ name: b.name, input: b.input }))
        };
      }
    },
    [
      { id: 'claude-opus-4-20250514', label: 'Claude Opus 4', providerId: 'anthropic' },
      { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', providerId: 'anthropic' },
      { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5', providerId: 'anthropic' },
    ],
    { apiKeyField: { label: 'Anthropic API Key', placeholder: 'sk-ant-...', configKey: 'anthropicApiKey' } }
  );

  // OpenAI
  registerProvider(
    {
      id: 'openai',
      name: 'OpenAI',
      async sendMessage({ apiKey, model, system, messages, tools, maxTokens = 4096 }) {
        const baseUrl = loadLLMConfig().openaiBaseUrl || 'https://api.openai.com/v1';
        const body: Record<string, unknown> = {
          model, max_tokens: maxTokens,
          messages: [{ role: 'system', content: system }, ...messages.map((m: LLMMessage) => ({ role: m.role, content: m.content }))]
        };
        if (tools?.length) body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));

        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
          body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`OpenAI (${res.status}): ${(await res.text()).slice(0, 200)}`);
        const data = await res.json();
        const choice = data.choices?.[0];
        return {
          text: choice?.message?.content ?? '',
          toolCalls: (choice?.message?.tool_calls ?? []).map((tc: { function: { name: string; arguments: string } }) => ({ name: tc.function.name, input: JSON.parse(tc.function.arguments) }))
        };
      }
    },
    [
      { id: 'gpt-4.1', label: 'GPT-4.1', providerId: 'openai' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini', providerId: 'openai' },
      { id: 'gpt-4.1-nano', label: 'GPT-4.1 Nano', providerId: 'openai' },
      { id: 'o3', label: 'o3', providerId: 'openai' },
      { id: 'o4-mini', label: 'o4-mini', providerId: 'openai' },
    ],
    {
      apiKeyField: { label: 'OpenAI API Key', placeholder: 'sk-...', configKey: 'openaiApiKey' },
      baseUrlField: { label: 'OpenAI Base URL', placeholder: 'https://api.openai.com/v1', configKey: 'openaiBaseUrl', description: 'Change for Groq, Together, Mistral, or any OpenAI-compatible API' }
    }
  );

  // OpenRouter
  registerProvider(
    {
      id: 'openrouter',
      name: 'OpenRouter',
      async sendMessage({ apiKey, model, system, messages, tools, maxTokens = 4096 }) {
        const body: Record<string, unknown> = {
          model, max_tokens: maxTokens,
          messages: [{ role: 'system', content: system }, ...messages.map((m: LLMMessage) => ({ role: m.role, content: m.content }))]
        };
        if (tools?.length) body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));

        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}`, 'HTTP-Referer': 'https://rorschach.md', 'X-Title': 'rorschach.md' },
          body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`OpenRouter (${res.status}): ${(await res.text()).slice(0, 200)}`);
        const data = await res.json();
        const choice = data.choices?.[0];
        return {
          text: choice?.message?.content ?? '',
          toolCalls: (choice?.message?.tool_calls ?? []).map((tc: { function: { name: string; arguments: string } }) => ({ name: tc.function.name, input: JSON.parse(tc.function.arguments) }))
        };
      }
    },
    [
      { id: 'anthropic/claude-opus-4', label: 'Claude Opus 4 (OR)', providerId: 'openrouter' },
      { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4 (OR)', providerId: 'openrouter' },
      { id: 'openai/gpt-4.1', label: 'GPT-4.1 (OR)', providerId: 'openrouter' },
      { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (OR)', providerId: 'openrouter' },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (OR)', providerId: 'openrouter' },
      { id: 'meta-llama/llama-4-maverick', label: 'Llama 4 Maverick (OR)', providerId: 'openrouter' },
      { id: 'deepseek/deepseek-r1', label: 'DeepSeek R1 (OR)', providerId: 'openrouter' },
    ],
    { apiKeyField: { label: 'OpenRouter API Key', placeholder: 'sk-or-...', configKey: 'openrouterApiKey' } }
  );

  // Ollama
  registerProvider(
    {
      id: 'ollama',
      name: 'Ollama (Local)',
      async sendMessage({ model, system, messages, maxTokens = 4096 }) {
        const baseUrl = loadLLMConfig().ollamaBaseUrl || 'http://localhost:11434';
        const res = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model, stream: false, options: { num_predict: maxTokens },
            messages: [{ role: 'system', content: system }, ...messages.map((m: LLMMessage) => ({ role: m.role, content: m.content }))]
          })
        });
        if (!res.ok) throw new Error(`Ollama (${res.status}): ${(await res.text()).slice(0, 200)}`);
        const data = await res.json();
        return { text: data.message?.content ?? '', toolCalls: [] as LLMToolCall[] };
      }
    },
    [
      { id: 'llama3.3', label: 'Llama 3.3 (Local)', providerId: 'ollama' },
      { id: 'mistral', label: 'Mistral (Local)', providerId: 'ollama' },
      { id: 'qwen2.5', label: 'Qwen 2.5 (Local)', providerId: 'ollama' },
    ],
    { baseUrlField: { label: 'Ollama Base URL', placeholder: 'http://localhost:11434', configKey: 'ollamaBaseUrl', description: 'For local models via Ollama. No API key needed.' } }
  );
}
