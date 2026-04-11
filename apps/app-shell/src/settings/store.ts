/**
 * Centralized settings store.
 *
 * Core settings live in one JSON object:
 *   localStorage["rorschach.settings.v1"] → { "theme": "...", "editor.fontSize": 17, ... }
 *
 * Plugin settings each get their own JSON object:
 *   localStorage["rorschach.settings.plugins.<id>.v1"] → { "model": "...", "anthropicKey": "...", ... }
 */

const CORE_KEY = 'rorschach.settings.v1';
const PLUGIN_PREFIX = 'rorschach.settings.plugins.';
const PLUGIN_SUFFIX = '.v1';

// ── Core settings ──

function loadCore(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(CORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    }
  } catch { /* ignore */ }
  return {};
}

function saveCore(data: Record<string, unknown>): void {
  localStorage.setItem(CORE_KEY, JSON.stringify(data));
}

export function getCoreValue(key: string): string {
  const data = loadCore();
  const val = data[key];
  return typeof val === 'string' ? val : typeof val === 'number' ? String(val) : '';
}

export function setCoreValue(key: string, value: string): void {
  const data = loadCore();
  data[key] = value;
  saveCore(data);
}

// ── Plugin settings ──

function pluginStorageKey(pluginId: string): string {
  return `${PLUGIN_PREFIX}${pluginId}${PLUGIN_SUFFIX}`;
}

function loadPlugin(pluginId: string): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(pluginStorageKey(pluginId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    }
  } catch { /* ignore */ }
  return {};
}

function savePlugin(pluginId: string, data: Record<string, unknown>): void {
  localStorage.setItem(pluginStorageKey(pluginId), JSON.stringify(data));
}

export function getPluginValue(pluginId: string, key: string): string {
  const data = loadPlugin(pluginId);
  const val = data[key];
  return typeof val === 'string' ? val : typeof val === 'number' ? String(val) : '';
}

export function setPluginValue(pluginId: string, key: string, value: string): void {
  const data = loadPlugin(pluginId);
  data[key] = value;
  savePlugin(pluginId, data);
}

// ── Migration from legacy scattered keys ──

const LEGACY_MIGRATIONS: { legacyKey: string; target: 'core'; settingKey: string; transform?(raw: string): string }[] = [
  { legacyKey: 'rorschach.theme-key.v1', target: 'core', settingKey: 'theme' },
  { legacyKey: 'rorschach.editor-font.v1', target: 'core', settingKey: 'editor.font' },
  { legacyKey: 'rorschach.editor-font-size.v1', target: 'core', settingKey: 'editor.fontSize' },
  {
    legacyKey: 'rorschach.publish-config.v1',
    target: 'core',
    settingKey: 'publishing.target',
    transform: (raw) => { try { return JSON.parse(raw)?.targetRepoPath ?? ''; } catch { return ''; } }
  },
];

const LEGACY_LLM_KEY = 'rorschach.llm-config.v1';
const LLM_PLUGIN_ID = 'ai-assistant';
const LLM_FIELD_MAP: Record<string, string> = {
  selectedModel: 'model',
  anthropicApiKey: 'anthropicKey',
  openaiApiKey: 'openaiKey',
  openrouterApiKey: 'openrouterKey',
  openaiBaseUrl: 'openaiBaseUrl',
  ollamaBaseUrl: 'ollamaBaseUrl',
};

export function migrateFromLegacyKeys(): void {
  // Only migrate once — if core key already exists, skip
  if (localStorage.getItem(CORE_KEY)) return;

  const core = loadCore();
  let migrated = false;

  for (const m of LEGACY_MIGRATIONS) {
    const raw = localStorage.getItem(m.legacyKey);
    if (raw !== null) {
      core[m.settingKey] = m.transform ? m.transform(raw) : raw;
      migrated = true;
    }
  }

  if (migrated) saveCore(core);

  // Migrate LLM config
  const llmRaw = localStorage.getItem(LEGACY_LLM_KEY);
  if (llmRaw) {
    try {
      const llm = JSON.parse(llmRaw);
      const plugin = loadPlugin(LLM_PLUGIN_ID);
      let llmMigrated = false;
      for (const [oldKey, newKey] of Object.entries(LLM_FIELD_MAP)) {
        if (typeof llm[oldKey] === 'string' && llm[oldKey]) {
          plugin[newKey] = llm[oldKey];
          llmMigrated = true;
        }
      }
      if (llmMigrated) savePlugin(LLM_PLUGIN_ID, plugin);
    } catch { /* ignore */ }
  }

  // Phase 2: split ai-assistant into per-provider plugins
  migrateAiAssistantToProviders();
}

// ── Migrate ai-assistant plugin to per-provider plugins ──

const PROVIDER_MIGRATION_FLAG = 'rorschach.migration.ai-to-providers';

export function migrateAiAssistantToProviders(): void {
  if (localStorage.getItem(PROVIDER_MIGRATION_FLAG)) return;

  const old = loadPlugin('ai-assistant');
  if (!old || Object.keys(old).length === 0) {
    localStorage.setItem(PROVIDER_MIGRATION_FLAG, '1');
    return;
  }

  const fieldMigrations: [string, string, string][] = [
    ['anthropicKey', 'anthropic', 'apiKey'],
    ['openaiKey', 'openai', 'apiKey'],
    ['openrouterKey', 'openrouter', 'apiKey'],
    ['openaiBaseUrl', 'openai', 'baseUrl'],
    ['ollamaBaseUrl', 'ollama', 'baseUrl'],
  ];

  for (const [oldKey, pluginId, newKey] of fieldMigrations) {
    const val = old[oldKey];
    if (typeof val === 'string' && val) {
      setPluginValue(pluginId, newKey, val);
    }
  }

  if (typeof old['model'] === 'string' && old['model']) {
    setPluginValue('ai-assistant', 'selectedModel', old['model'] as string);
  }

  localStorage.setItem(PROVIDER_MIGRATION_FLAG, '1');
}

// ── Debug / export ──

export function exportAllSettings(): { core: Record<string, unknown>; plugins: Record<string, Record<string, unknown>> } {
  const plugins: Record<string, Record<string, unknown>> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(PLUGIN_PREFIX) && key.endsWith(PLUGIN_SUFFIX)) {
      const pluginId = key.slice(PLUGIN_PREFIX.length, -PLUGIN_SUFFIX.length);
      plugins[pluginId] = loadPlugin(pluginId);
    }
  }
  return { core: loadCore(), plugins };
}
