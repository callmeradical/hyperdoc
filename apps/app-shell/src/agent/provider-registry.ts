/**
 * Central provider plugin registry.
 *
 * Each provider calls registerProviderPlugin() on import, declaring
 * its LLM implementation, supported models, and settings.
 * Settings are auto-registered under the 'ai' category, grouped by provider name.
 */

import type { LLMProvider, ModelOption } from './providers';
import { registerSetting } from '../settings/registry';
import { getPluginValue, setPluginValue } from '../settings/store';

// ── Types ──

export interface ProviderSettingDef {
  key: string;
  label: string;
  type: 'password' | 'text';
  placeholder: string;
  description?: string;
  defaultValue?: string;
}

export interface ProviderPluginConfig {
  provider: LLMProvider;
  models: ModelOption[];
  settings: ProviderSettingDef[];
}

// ── Internal state ──

const providers = new Map<string, LLMProvider>();
const allModels: ModelOption[] = [];

// ── Registration ──

export function registerProviderPlugin(config: ProviderPluginConfig): void {
  const { provider, models, settings } = config;

  providers.set(provider.id, provider);

  for (const model of models) {
    if (!allModels.find((m) => m.id === model.id)) {
      allModels.push(model);
    }
  }

  for (const setting of settings) {
    registerSetting({
      id: `ai.${provider.id}.${setting.key}`,
      label: setting.label,
      description: setting.description,
      category: 'ai',
      group: provider.name,
      type: setting.type,
      placeholder: setting.placeholder,
      getValue: () => getPluginValue(provider.id, setting.key) || setting.defaultValue || '',
      setValue: (v) => setPluginValue(provider.id, setting.key, v),
    });
  }
}

// ── Queries ──

export function getProvider(id: string): LLMProvider | null {
  return providers.get(id) ?? null;
}

export function getRegisteredModels(): ModelOption[] {
  return [...allModels];
}

export function getProviderForModel(modelId: string): { provider: LLMProvider; model: ModelOption } | null {
  const model = allModels.find((m) => m.id === modelId);
  if (!model) return null;
  const provider = providers.get(model.providerId);
  if (!provider) return null;
  return { provider, model };
}

export function getProviderSetting(providerId: string, key: string): string {
  return getPluginValue(providerId, key);
}

export function getApiKeyForProvider(providerId: string): string {
  return getPluginValue(providerId, 'apiKey');
}
