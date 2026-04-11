import { registerCategory, registerSetting } from './registry';
import { registerFabAction } from './fab-registry';
import { loadLLMConfig, saveLLMConfig, MODEL_OPTIONS } from '../agent/providers';

export interface BuiltinSettingsBindings {
  getTheme(): string;
  setTheme(theme: string): void;
  getFontSize(): number;
  setFontSize(size: number): void;
  getPublishTarget(): string;
  setPublishTarget(path: string): void;
}

export function registerBuiltinSettings(bindings: BuiltinSettingsBindings): void {
  // Categories
  registerCategory({ id: 'appearance', label: 'Appearance', icon: '\uD83C\uDFA8', order: 1 });
  registerCategory({ id: 'editor', label: 'Editor', icon: '\u270E', order: 2 });
  registerCategory({ id: 'ai', label: 'AI Assistant', icon: '\uD83E\uDD16', order: 3 });
  registerCategory({ id: 'publishing', label: 'Publishing', icon: '\uD83D\uDE80', order: 4 });

  // Appearance
  registerSetting({
    id: 'appearance.theme',
    label: 'Theme',
    description: 'Switch between dark and light mode',
    category: 'appearance',
    type: 'pills',
    options: [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }],
    getValue: bindings.getTheme,
    setValue: bindings.setTheme
  });

  // Editor
  registerSetting({
    id: 'editor.fontSize',
    label: 'Font Size',
    description: 'Editor text size in pixels',
    category: 'editor',
    type: 'pills',
    options: [14, 16, 17, 18, 20, 22, 24].map((s) => ({ value: String(s), label: String(s) })),
    getValue: () => String(bindings.getFontSize()),
    setValue: (v) => bindings.setFontSize(Number(v))
  });

  // AI - Model
  registerSetting({
    id: 'ai.model',
    label: 'Model',
    description: 'Select which AI model to use',
    category: 'ai',
    type: 'select',
    options: MODEL_OPTIONS.map((m) => ({ value: m.id, label: m.label })),
    getValue: () => loadLLMConfig().selectedModel,
    setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), selectedModel: v })
  });

  // AI - Keys
  registerSetting({
    id: 'ai.anthropicKey',
    label: 'Anthropic API Key',
    description: 'Required for Claude models',
    category: 'ai',
    type: 'password',
    placeholder: 'sk-ant-...',
    getValue: () => loadLLMConfig().anthropicApiKey,
    setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), anthropicApiKey: v })
  });

  registerSetting({
    id: 'ai.openaiKey',
    label: 'OpenAI API Key',
    description: 'Required for GPT models',
    category: 'ai',
    type: 'password',
    placeholder: 'sk-...',
    getValue: () => loadLLMConfig().openaiApiKey,
    setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), openaiApiKey: v })
  });

  registerSetting({
    id: 'ai.openrouterKey',
    label: 'OpenRouter API Key',
    description: 'Access many models via one key — openrouter.ai',
    category: 'ai',
    type: 'password',
    placeholder: 'sk-or-...',
    getValue: () => loadLLMConfig().openrouterApiKey,
    setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), openrouterApiKey: v })
  });

  registerSetting({
    id: 'ai.openaiBaseUrl',
    label: 'OpenAI Base URL',
    description: 'Change for Groq, Together, Mistral, or any OpenAI-compatible API',
    category: 'ai',
    type: 'text',
    placeholder: 'https://api.openai.com/v1',
    getValue: () => loadLLMConfig().openaiBaseUrl,
    setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), openaiBaseUrl: v })
  });

  registerSetting({
    id: 'ai.ollamaBaseUrl',
    label: 'Ollama Base URL',
    description: 'For local models via Ollama',
    category: 'ai',
    type: 'text',
    placeholder: 'http://localhost:11434',
    getValue: () => loadLLMConfig().ollamaBaseUrl,
    setValue: (v) => saveLLMConfig({ ...loadLLMConfig(), ollamaBaseUrl: v })
  });

  // Publishing
  registerSetting({
    id: 'publishing.target',
    label: 'Target Repository',
    description: 'Git repository path where published documents are committed',
    category: 'publishing',
    type: 'text',
    placeholder: '/path/to/target-repo',
    getValue: bindings.getPublishTarget,
    setValue: bindings.setPublishTarget
  });

  // Built-in FAB actions
  registerFabAction({ id: 'publish', label: 'Publish', icon: '\u25B2', order: 1, accent: true, handler: () => {} });
  registerFabAction({ id: 'ai-assistant', label: 'AI Assistant', icon: '\u270E', order: 2, handler: () => {} });
  registerFabAction({ id: 'collaborate', label: 'Collaborate', icon: '\uD83D\uDC65', order: 3, handler: () => {} });
  registerFabAction({ id: 'export-pdf', label: 'Export PDF', icon: '\uD83D\uDCC4', order: 4, handler: () => {} });
  registerFabAction({ id: 'version-history', label: 'Version History', icon: '\uD83D\uDD51', order: 5, handler: () => {} });
}
