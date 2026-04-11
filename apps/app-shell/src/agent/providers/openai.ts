import { registerProviderPlugin, getProviderSetting } from '../provider-registry';
import type { LLMToolCall } from '../providers';

registerProviderPlugin({
  provider: {
    id: 'openai',
    name: 'OpenAI',
    async sendMessage({ apiKey, model, system, messages, tools, maxTokens = 4096 }) {
      const baseUrl = getProviderSetting('openai', 'baseUrl') || 'https://api.openai.com/v1';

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
  },
  models: [
    { id: 'gpt-4.1', label: 'GPT-4.1', providerId: 'openai' },
    { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini', providerId: 'openai' },
    { id: 'gpt-4.1-nano', label: 'GPT-4.1 Nano', providerId: 'openai' },
    { id: 'o3', label: 'o3', providerId: 'openai' },
    { id: 'o4-mini', label: 'o4-mini', providerId: 'openai' },
  ],
  settings: [
    { key: 'apiKey', label: 'API Key', type: 'password', placeholder: 'sk-...', description: 'Required for GPT models' },
    { key: 'baseUrl', label: 'Base URL', type: 'text', placeholder: 'https://api.openai.com/v1', defaultValue: 'https://api.openai.com/v1', description: 'Change for Groq, Together, Mistral, or any OpenAI-compatible API' },
  ],
});
