import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createThemeRegistry } from './registry';
import { applyTheme, type ThemeDefinition } from './index';

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
  clear: () => store.clear(),
  get length() { return store.size; },
  key: (i: number) => [...store.keys()][i] ?? null,
};

const builtinDark: ThemeDefinition = {
  key: 'test-dark',
  name: 'Test Dark',
  family: 'test',
  appearance: 'dark',
  tokens: {
    '--hd-bg': '#000', '--hd-fg': '#fff', '--hd-fg-muted': '#aaa', '--hd-fg-subtle': '#888',
    '--hd-border': '#333', '--hd-border-subtle': '#222',
    '--hd-surface': '#111', '--hd-surface-raised': '#1a1a1a', '--hd-surface-active': '#0a0a0a',
    '--hd-accent': '#00f', '--hd-accent-solid': '#00f', '--hd-accent-muted': '#009', '--hd-accent-subtle': '#003',
    '--hd-success': '#0f0', '--hd-danger': '#f00', '--hd-warning': '#ff0', '--hd-cyan': '#0ff',
  },
};

const builtinLight: ThemeDefinition = {
  ...builtinDark,
  key: 'test-light',
  name: 'Test Light',
  appearance: 'light',
};

function validCustomTheme(overrides: Partial<ThemeDefinition> = {}): ThemeDefinition {
  return {
    key: 'custom-nord',
    name: 'Nord Dark',
    family: 'nord',
    appearance: 'dark',
    tokens: { ...builtinDark.tokens },
    ...overrides,
  };
}

describe('ThemeRegistry', () => {
  beforeEach(() => store.clear());

  it('includes all built-in themes', () => {
    const registry = createThemeRegistry([builtinDark, builtinLight]);
    const all = registry.getAllThemes();
    expect(all).toHaveLength(2);
    expect(all.map((t) => t.key)).toContain('test-dark');
    expect(all.map((t) => t.key)).toContain('test-light');
  });

  it('installs a custom theme and makes it available', () => {
    const registry = createThemeRegistry([builtinDark]);
    const result = registry.installCustomTheme(validCustomTheme(), { source: 'file', sourceRef: 'nord.json', enabled: true });
    expect(result.valid).toBe(true);
    expect(registry.getAllThemes()).toHaveLength(2);
    expect(registry.getThemeByKey('custom-nord')?.name).toBe('Nord Dark');
  });

  it('rejects custom theme with built-in key collision', () => {
    const registry = createThemeRegistry([builtinDark]);
    const result = registry.installCustomTheme(
      validCustomTheme({ key: 'test-dark' }),
      { source: 'file', sourceRef: 'clash.json', enabled: true },
    );
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain('conflicts with a built-in');
    expect(registry.getAllThemes()).toHaveLength(1);
  });

  it('removes custom themes but not built-ins', () => {
    const registry = createThemeRegistry([builtinDark]);
    registry.installCustomTheme(validCustomTheme(), { source: 'file', sourceRef: 'n.json', enabled: true });
    expect(registry.removeCustomTheme('test-dark')).toBe(false); // built-in
    expect(registry.removeCustomTheme('custom-nord')).toBe(true);
    expect(registry.getAllThemes()).toHaveLength(1);
    expect(registry.getThemeByKey('custom-nord')).toBeNull();
  });

  it('notifies subscribers on install and remove', () => {
    const registry = createThemeRegistry([builtinDark]);
    const listener = vi.fn();
    registry.subscribe(listener);

    registry.installCustomTheme(validCustomTheme(), { source: 'url', sourceRef: 'https://x.com/t.json', enabled: true });
    expect(listener).toHaveBeenCalledTimes(1);

    registry.removeCustomTheme('custom-nord');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('includes custom theme families in getThemeFamilies', () => {
    const registry = createThemeRegistry([builtinDark]);
    registry.installCustomTheme(validCustomTheme(), { source: 'file', sourceRef: 'n.json', enabled: true });
    const families = registry.getThemeFamilies();
    expect(families.map((f) => f.id)).toContain('nord');
    expect(families.find((f) => f.id === 'nord')?.themes).toHaveLength(1);
  });

  it('disabled custom themes are excluded from getAllThemes but present in getCustomThemes', () => {
    const registry = createThemeRegistry([builtinDark]);
    registry.installCustomTheme(validCustomTheme(), { source: 'file', sourceRef: 'n.json', enabled: true });
    registry.setCustomThemeEnabled('custom-nord', false);
    expect(registry.getAllThemes()).toHaveLength(1);
    expect(registry.getCustomThemes()).toHaveLength(1);
    expect(registry.getCustomThemes()[0].metadata.enabled).toBe(false);
  });

  it('unsubscribe stops notifications', () => {
    const registry = createThemeRegistry([builtinDark]);
    const listener = vi.fn();
    const unsub = registry.subscribe(listener);
    unsub();
    registry.installCustomTheme(validCustomTheme(), { source: 'file', sourceRef: 'n.json', enabled: true });
    expect(listener).not.toHaveBeenCalled();
  });

  it('applyTheme resolves custom themes through registry', () => {
    const registry = createThemeRegistry([builtinDark]);
    registry.installCustomTheme(validCustomTheme(), { source: 'file', sourceRef: 'n.json', enabled: true });

    const tokenMap: Record<string, string> = {};
    const applied = applyTheme('custom-nord', {
      registry,
      target: { style: { setProperty(n: string, v: string) { tokenMap[n] = v; } } },
    });

    expect(applied.key).toBe('custom-nord');
    expect(tokenMap['--hd-bg']).toBe('#000');
  });
});
