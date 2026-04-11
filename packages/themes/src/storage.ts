import type { ThemeDefinition } from './index';

export interface CustomThemeMetadata {
  installedAt: number;
  source: 'file' | 'url';
  sourceRef: string;
  enabled: boolean;
}

export interface CustomThemeEntry {
  definition: ThemeDefinition;
  metadata: CustomThemeMetadata;
}

const STORAGE_KEY = 'rorschach.custom-themes.v1';

export function loadCustomThemes(): CustomThemeEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as CustomThemeEntry[];
  } catch {
    return [];
  }
}

export function saveCustomThemes(entries: CustomThemeEntry[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}
