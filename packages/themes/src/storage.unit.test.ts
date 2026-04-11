import { describe, expect, it, beforeEach } from 'vitest';
import { loadCustomThemes, saveCustomThemes, type CustomThemeEntry } from './storage';

// Minimal localStorage shim for node
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
  clear: () => store.clear(),
  get length() { return store.size; },
  key: (i: number) => [...store.keys()][i] ?? null,
};

const sampleEntry: CustomThemeEntry = {
  definition: {
    key: 'custom-nord',
    name: 'Nord Dark',
    family: 'nord',
    appearance: 'dark',
    tokens: {
      '--hd-bg': '#2e3440', '--hd-fg': '#eceff4', '--hd-fg-muted': '#d8dee9',
      '--hd-fg-subtle': '#4c566a', '--hd-border': '#3b4252', '--hd-border-subtle': '#434c5e',
      '--hd-surface': '#3b4252', '--hd-surface-raised': '#434c5e', '--hd-surface-active': '#2e3440',
      '--hd-accent': 'rgba(136, 192, 208, 0.8)', '--hd-accent-solid': '#88c0d0',
      '--hd-accent-muted': 'rgba(136, 192, 208, 0.3)', '--hd-accent-subtle': 'rgba(136, 192, 208, 0.12)',
      '--hd-success': '#a3be8c', '--hd-danger': '#bf616a', '--hd-warning': '#ebcb8b', '--hd-cyan': '#8fbcbb',
    },
  },
  metadata: { installedAt: 1712880000000, source: 'file', sourceRef: 'nord.json', enabled: true },
};

describe('custom theme storage', () => {
  beforeEach(() => store.clear());

  it('round-trips custom themes through save and load', () => {
    saveCustomThemes([sampleEntry]);
    const loaded = loadCustomThemes();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].definition.key).toBe('custom-nord');
    expect(loaded[0].metadata.source).toBe('file');
  });

  it('returns empty array when storage is empty', () => {
    expect(loadCustomThemes()).toEqual([]);
  });

  it('returns empty array when storage contains corrupt JSON', () => {
    localStorage.setItem('rorschach.custom-themes.v1', '{not valid json!!!');
    expect(loadCustomThemes()).toEqual([]);
  });
});
