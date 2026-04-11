import { registerProviderPlugin } from '../provider-registry';
import type { LLMToolCall } from '../providers';

registerProviderPlugin({
  provider: {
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
  },
  models: [
    { id: 'claude-opus-4-20250514', label: 'Claude Opus 4', providerId: 'anthropic' },
    { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', providerId: 'anthropic' },
    { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5', providerId: 'anthropic' },
  ],
  settings: [
    { key: 'apiKey', label: 'API Key', type: 'password', placeholder: 'sk-ant-...', description: 'Required for Claude models' },
  ],
});
