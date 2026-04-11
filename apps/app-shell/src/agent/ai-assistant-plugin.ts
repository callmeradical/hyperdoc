/**
 * AI Assistant plugin.
 *
 * Registers itself as a plugin with:
 * - Settings category ("AI Assistant")
 * - Model selector (reads available models from provider registry)
 * - FAB action
 *
 * Depends on: at least one model provider plugin being registered.
 * Settings stored in: rorschach.settings.plugins.ai-assistant.v1
 */

import { registerCategory, registerSetting } from '../settings/registry';
import { registerFabAction } from '../settings/fab-registry';
import { getPluginValue, setPluginValue } from '../settings/store';
import { getRegisteredModels } from './provider-registry';

const PLUGIN_ID = 'ai-assistant';

export function registerAiAssistantPlugin(): void {
  // Category
  registerCategory({ id: 'ai', label: 'AI Assistant', icon: '\uD83E\uDD16', order: 10 });

  // Model selector — populated dynamically from registered providers
  registerSetting({
    id: 'ai.selectedModel',
    label: 'Model',
    description: 'Select which AI model to use',
    category: 'ai',
    type: 'select',
    options: getRegisteredModels().map((m) => ({ value: m.id, label: m.label })),
    loadOptions: async () => getRegisteredModels().map((m) => ({ value: m.id, label: m.label })),
    getValue: () => getPluginValue(PLUGIN_ID, 'selectedModel') || 'claude-sonnet-4-20250514',
    setValue: (v) => setPluginValue(PLUGIN_ID, 'selectedModel', v)
  });

  // NOTE: Provider-specific settings (API keys, base URLs) are registered
  // by each provider plugin in ./providers/*.ts — they show grouped under the AI category.

  // FAB action
  registerFabAction({ id: 'ai-assistant', label: 'AI Assistant', icon: '\u270E', order: 2, handler: () => {} });
}
