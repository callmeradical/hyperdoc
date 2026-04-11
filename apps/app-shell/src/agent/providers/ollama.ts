import { registerProviderPlugin, getProviderSetting } from '../provider-registry';

registerProviderPlugin({
  provider: {
    id: 'ollama',
    name: 'Ollama (Local)',
    async sendMessage({ model, system, messages, maxTokens = 4096 }) {
      const baseUrl = getProviderSetting('ollama', 'baseUrl') || 'http://localhost:11434';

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
  },
  models: [
    { id: 'llama3.3', label: 'Llama 3.3 (Local)', providerId: 'ollama' },
    { id: 'mistral', label: 'Mistral (Local)', providerId: 'ollama' },
    { id: 'qwen2.5', label: 'Qwen 2.5 (Local)', providerId: 'ollama' },
  ],
  settings: [
    { key: 'baseUrl', label: 'Base URL', type: 'text', placeholder: 'http://localhost:11434', defaultValue: 'http://localhost:11434', description: 'For local models via Ollama — no API key needed' },
  ],
});
