import { registerProviderPlugin } from '../provider-registry';
import type { LLMToolCall } from '../providers';

registerProviderPlugin({
  provider: {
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
  },
  models: [
    { id: 'anthropic/claude-opus-4', label: 'Claude Opus 4 (OR)', providerId: 'openrouter' },
    { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4 (OR)', providerId: 'openrouter' },
    { id: 'openai/gpt-4.1', label: 'GPT-4.1 (OR)', providerId: 'openrouter' },
    { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (OR)', providerId: 'openrouter' },
    { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (OR)', providerId: 'openrouter' },
    { id: 'meta-llama/llama-4-maverick', label: 'Llama 4 Maverick (OR)', providerId: 'openrouter' },
    { id: 'deepseek/deepseek-r1', label: 'DeepSeek R1 (OR)', providerId: 'openrouter' },
  ],
  settings: [
    { key: 'apiKey', label: 'API Key', type: 'password', placeholder: 'sk-or-...', description: 'Access many models via one key — openrouter.ai' },
  ],
});
