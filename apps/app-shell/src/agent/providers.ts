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

// ── Anthropic (Claude) ──

const anthropicProvider: LLMProvider = {
  id: 'anthropic',
  name: 'Anthropic',
  async sendMessage({ apiKey, model, system, messages, tools, maxTokens = 4096 }) {
    const body: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.content }))
    };

    if (tools && tools.length > 0) {
      body.tools = tools;
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Anthropic API error (${res.status}): ${err.slice(0, 200)}`);
    }

    const data = await res.json();
    const text = (data.content ?? [])
      .filter((b: { type: string }) => b.type === 'text')
      .map((b: { text: string }) => b.text)
      .join('\n\n');

    const toolCalls: LLMToolCall[] = (data.content ?? [])
      .filter((b: { type: string }) => b.type === 'tool_use')
      .map((b: { name: string; input: Record<string, string> }) => ({
        name: b.name,
        input: b.input
      }));

    return { text, toolCalls };
  }
};

// ── OpenAI-compatible (OpenAI, Groq, Together, Mistral, etc.) ──

const openaiProvider: LLMProvider = {
  id: 'openai',
  name: 'OpenAI',
  async sendMessage({ apiKey, model, system, messages, tools, maxTokens = 4096 }) {
    const baseUrl = getOpenAIBaseUrl();

    const openaiMessages = [
      { role: 'system', content: system },
      ...messages.map((m) => ({ role: m.role, content: m.content }))
    ];

    const body: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      messages: openaiMessages
    };

    if (tools && tools.length > 0) {
      body.tools = tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.input_schema
        }
      }));
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${err.slice(0, 200)}`);
    }

    const data = await res.json();
    const choice = data.choices?.[0];
    const text = choice?.message?.content ?? '';

    const toolCalls: LLMToolCall[] = (choice?.message?.tool_calls ?? []).map(
      (tc: { function: { name: string; arguments: string } }) => ({
        name: tc.function.name,
        input: JSON.parse(tc.function.arguments)
      })
    );

    return { text, toolCalls };
  }
};

// ── Ollama (local) ──

const ollamaProvider: LLMProvider = {
  id: 'ollama',
  name: 'Ollama (Local)',
  async sendMessage({ model, system, messages, maxTokens = 4096 }) {
    const baseUrl = getOllamaBaseUrl();

    const ollamaMessages = [
      { role: 'system', content: system },
      ...messages.map((m) => ({ role: m.role, content: m.content }))
    ];

    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: ollamaMessages,
        stream: false,
        options: { num_predict: maxTokens }
      })
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Ollama error (${res.status}): ${err.slice(0, 200)}`);
    }

    const data = await res.json();
    return { text: data.message?.content ?? '', toolCalls: [] };
  }
};

// ── OpenRouter (many models via one API) ──

const openRouterProvider: LLMProvider = {
  id: 'openrouter',
  name: 'OpenRouter',
  async sendMessage({ apiKey, model, system, messages, tools, maxTokens = 4096 }) {
    const openaiMessages = [
      { role: 'system', content: system },
      ...messages.map((m) => ({ role: m.role, content: m.content }))
    ];

    const body: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      messages: openaiMessages
    };

    if (tools && tools.length > 0) {
      body.tools = tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.input_schema
        }
      }));
    }

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://rorschach.md',
        'X-Title': 'rorschach.md'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`OpenRouter error (${res.status}): ${err.slice(0, 200)}`);
    }

    const data = await res.json();
    const choice = data.choices?.[0];
    const text = choice?.message?.content ?? '';

    const toolCalls: LLMToolCall[] = (choice?.message?.tool_calls ?? []).map(
      (tc: { function: { name: string; arguments: string } }) => ({
        name: tc.function.name,
        input: JSON.parse(tc.function.arguments)
      })
    );

    return { text, toolCalls };
  }
};

// ── Registry ──

const PROVIDERS: Record<string, LLMProvider> = {
  anthropic: anthropicProvider,
  openai: openaiProvider,
  openrouter: openRouterProvider,
  ollama: ollamaProvider
};

export const MODEL_OPTIONS: ModelOption[] = [
  // Anthropic direct
  { id: 'claude-opus-4-20250514', label: 'Claude Opus 4', providerId: 'anthropic' },
  { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', providerId: 'anthropic' },
  { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5', providerId: 'anthropic' },
  // OpenAI direct
  { id: 'gpt-4.1', label: 'GPT-4.1', providerId: 'openai' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini', providerId: 'openai' },
  { id: 'gpt-4.1-nano', label: 'GPT-4.1 Nano', providerId: 'openai' },
  { id: 'o3', label: 'o3', providerId: 'openai' },
  { id: 'o4-mini', label: 'o4-mini', providerId: 'openai' },
  // OpenRouter
  { id: 'anthropic/claude-opus-4', label: 'Claude Opus 4 (OR)', providerId: 'openrouter' },
  { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4 (OR)', providerId: 'openrouter' },
  { id: 'openai/gpt-4.1', label: 'GPT-4.1 (OR)', providerId: 'openrouter' },
  { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (OR)', providerId: 'openrouter' },
  { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (OR)', providerId: 'openrouter' },
  { id: 'meta-llama/llama-4-maverick', label: 'Llama 4 Maverick (OR)', providerId: 'openrouter' },
  { id: 'deepseek/deepseek-r1', label: 'DeepSeek R1 (OR)', providerId: 'openrouter' },
  // Ollama local
  { id: 'llama3.3', label: 'Llama 3.3 (Local)', providerId: 'ollama' },
  { id: 'mistral', label: 'Mistral (Local)', providerId: 'ollama' },
  { id: 'qwen2.5', label: 'Qwen 2.5 (Local)', providerId: 'ollama' },
];

export function getProvider(providerId: string): LLMProvider | null {
  return PROVIDERS[providerId] ?? null;
}

export function getProviderForModel(modelId: string): { provider: LLMProvider; model: ModelOption } | null {
  const model = MODEL_OPTIONS.find((m) => m.id === modelId);
  if (!model) return null;
  const provider = PROVIDERS[model.providerId];
  if (!provider) return null;
  return { provider, model };
}

// ── Config helpers ──

const CONFIG_KEY = 'rorschach.llm-config.v1';

export interface LLMConfig {
  selectedModel: string;
  anthropicApiKey: string;
  openaiApiKey: string;
  openrouterApiKey: string;
  openaiBaseUrl: string;
  ollamaBaseUrl: string;
}

export function loadLLMConfig(): LLMConfig {
  if (typeof window === 'undefined') return defaultConfig();
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return defaultConfig();
    return { ...defaultConfig(), ...JSON.parse(raw) };
  } catch {
    return defaultConfig();
  }
}

export function saveLLMConfig(config: LLMConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

function defaultConfig(): LLMConfig {
  return {
    selectedModel: 'claude-sonnet-4-20250514',
    anthropicApiKey: '',
    openaiApiKey: '',
    openrouterApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    ollamaBaseUrl: 'http://localhost:11434'
  };
}

function getOpenAIBaseUrl(): string {
  return loadLLMConfig().openaiBaseUrl || 'https://api.openai.com/v1';
}

function getOllamaBaseUrl(): string {
  return loadLLMConfig().ollamaBaseUrl || 'http://localhost:11434';
}

export function getApiKeyForProvider(providerId: string): string {
  const config = loadLLMConfig();
  switch (providerId) {
    case 'anthropic': return config.anthropicApiKey;
    case 'openai': return config.openaiApiKey;
    case 'openrouter': return config.openrouterApiKey;
    case 'ollama': return '';
    default: return '';
  }
}
