import type { ThemeDefinition, ThemeFamily } from './index';
import { validateThemeDefinition, type ThemeValidationResult } from './validation';
import { loadCustomThemes, saveCustomThemes, type CustomThemeEntry, type CustomThemeMetadata } from './storage';

export interface ThemeRegistry {
  getAllThemes(): ThemeDefinition[];
  getThemeByKey(key: string): ThemeDefinition | null;
  getThemeFamilies(): ThemeFamily[];
  getCustomThemes(): CustomThemeEntry[];
  installCustomTheme(definition: ThemeDefinition, metadata: Omit<CustomThemeMetadata, 'installedAt'>): ThemeValidationResult;
  removeCustomTheme(key: string): boolean;
  setCustomThemeEnabled(key: string, enabled: boolean): boolean;
  subscribe(listener: () => void): () => void;
}

export function createThemeRegistry(builtins: readonly ThemeDefinition[]): ThemeRegistry {
  const builtinKeys = new Set(builtins.map((t) => t.key));
  let customEntries: CustomThemeEntry[] = loadCustomThemes();
  const listeners = new Set<() => void>();

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function persist(): void {
    saveCustomThemes(customEntries);
    notify();
  }

  function enabledCustomThemes(): ThemeDefinition[] {
    return customEntries
      .filter((e) => e.metadata.enabled)
      .map((e) => e.definition);
  }

  return {
    getAllThemes(): ThemeDefinition[] {
      return [...builtins, ...enabledCustomThemes()];
    },

    getThemeByKey(key: string): ThemeDefinition | null {
      const builtin = builtins.find((t) => t.key === key);
      if (builtin) return builtin;
      const custom = customEntries.find((e) => e.definition.key === key && e.metadata.enabled);
      return custom?.definition ?? null;
    },

    getThemeFamilies(): ThemeFamily[] {
      const familyMap = new Map<string, ThemeDefinition[]>();
      for (const theme of this.getAllThemes()) {
        const existing = familyMap.get(theme.family) ?? [];
        existing.push(theme);
        familyMap.set(theme.family, existing);
      }
      return Array.from(familyMap.entries()).map(([id, themes]) => ({
        id,
        label: id.charAt(0).toUpperCase() + id.slice(1),
        themes,
      }));
    },

    getCustomThemes(): CustomThemeEntry[] {
      return [...customEntries];
    },

    installCustomTheme(definition: ThemeDefinition, metadata: Omit<CustomThemeMetadata, 'installedAt'>): ThemeValidationResult {
      const validation = validateThemeDefinition(definition);
      if (!validation.valid) return validation;

      if (builtinKeys.has(definition.key)) {
        return {
          valid: false,
          errors: [`Key "${definition.key}" conflicts with a built-in theme`],
          warnings: validation.warnings,
        };
      }

      // Replace existing custom theme with same key, or add new
      const existingIdx = customEntries.findIndex((e) => e.definition.key === definition.key);
      const entry: CustomThemeEntry = {
        definition,
        metadata: { ...metadata, installedAt: Date.now() },
      };

      if (existingIdx >= 0) {
        customEntries[existingIdx] = entry;
      } else {
        customEntries.push(entry);
      }

      persist();
      return validation;
    },

    removeCustomTheme(key: string): boolean {
      if (builtinKeys.has(key)) return false;
      const before = customEntries.length;
      customEntries = customEntries.filter((e) => e.definition.key !== key);
      if (customEntries.length !== before) {
        persist();
        return true;
      }
      return false;
    },

    setCustomThemeEnabled(key: string, enabled: boolean): boolean {
      const entry = customEntries.find((e) => e.definition.key === key);
      if (!entry) return false;
      entry.metadata.enabled = enabled;
      persist();
      return true;
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
