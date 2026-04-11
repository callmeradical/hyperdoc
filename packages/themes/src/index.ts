import type { ThemeRegistry } from './registry';

export interface ThemeDefinition {
  key: string;
  name: string;
  family: string;
  appearance: 'light' | 'dark';
  tokens: Record<string, string>;
}

export interface ThemeFamily {
  id: string;
  label: string;
  themes: ThemeDefinition[];
}

export type ThemeWarningReason = 'missing-key' | 'unknown-key';

export interface ThemeWarning {
  event: 'rorschach.theme.fallback';
  requestedKey: string | null;
  fallbackKey: string;
  reason: ThemeWarningReason;
  availableKeys: string[];
}

export type ThemeWarningLogger = (warning: ThemeWarning) => void;

export interface ThemeTarget {
  style: Pick<CSSStyleDeclaration, 'setProperty'>;
  setAttribute?(qualifiedName: string, value: string): void;
}

export interface ApplyThemeOptions {
  target?: ThemeTarget | null;
  logger?: ThemeWarningLogger;
  registry?: ThemeRegistry | null;
}

// Re-export sub-modules
export { validateThemeDefinition, type ThemeValidationResult } from './validation';
export { loadCustomThemes, saveCustomThemes, type CustomThemeEntry, type CustomThemeMetadata } from './storage';
export { createThemeRegistry, type ThemeRegistry } from './registry';

export const SAFE_DEFAULT_THEME_KEY = 'rorschach-dark';
export const DEFAULT_DARK_THEME_KEY = 'rorschach-dark';

const THEME_FALLBACK_EVENT = 'rorschach.theme.fallback';

/* ── Theme definitions ── */

export const THEMES: readonly ThemeDefinition[] = [
  // ── Rorschach ──
  {
    key: 'rorschach-dark',
    name: 'Rorschach Dark',
    family: 'rorschach',
    appearance: 'dark',
    tokens: {
      '--hd-bg': '#000000',
      '--hd-fg': '#ffffff',
      '--hd-fg-muted': '#aaaaaa',
      '--hd-fg-subtle': '#888888',
      '--hd-border': '#333333',
      '--hd-border-subtle': '#222222',
      '--hd-surface': '#111111',
      '--hd-surface-raised': '#1a1a1a',
      '--hd-surface-active': '#0a0a0a',
      '--hd-accent': 'rgba(134, 188, 37, 0.8)',
      '--hd-accent-solid': '#86BC25',
      '--hd-accent-muted': 'rgba(134, 188, 37, 0.3)',
      '--hd-accent-subtle': 'rgba(134, 188, 37, 0.12)',
      '--hd-success': '#50e3c2',
      '--hd-danger': '#fe354e',
      '--hd-warning': '#fffa72',
      '--hd-cyan': '#0097A9'
    }
  },
  {
    key: 'rorschach-light',
    name: 'Rorschach Light',
    family: 'rorschach',
    appearance: 'light',
    tokens: {
      '--hd-bg': '#ffffff',
      '--hd-fg': '#1a1a1a',
      '--hd-fg-muted': '#555555',
      '--hd-fg-subtle': '#999999',
      '--hd-border': '#d4d4d4',
      '--hd-border-subtle': '#e8e8e8',
      '--hd-surface': '#f5f5f5',
      '--hd-surface-raised': '#fafafa',
      '--hd-surface-active': '#eeeeee',
      '--hd-accent': 'rgba(134, 188, 37, 0.9)',
      '--hd-accent-solid': '#6a9a1f',
      '--hd-accent-muted': 'rgba(134, 188, 37, 0.2)',
      '--hd-accent-subtle': 'rgba(134, 188, 37, 0.08)',
      '--hd-success': '#12a085',
      '--hd-danger': '#c9243f',
      '--hd-warning': '#c7a019',
      '--hd-cyan': '#007a8a'
    }
  },

  // ── GitHub ──
  {
    key: 'github-dark',
    name: 'GitHub Dark',
    family: 'github',
    appearance: 'dark',
    tokens: {
      '--hd-bg': '#0d1117',
      '--hd-fg': '#e6edf3',
      '--hd-fg-muted': '#8b949e',
      '--hd-fg-subtle': '#6e7681',
      '--hd-border': '#30363d',
      '--hd-border-subtle': '#21262d',
      '--hd-surface': '#161b22',
      '--hd-surface-raised': '#1c2128',
      '--hd-surface-active': '#0d1117',
      '--hd-accent': 'rgba(56, 139, 253, 0.8)',
      '--hd-accent-solid': '#388bfd',
      '--hd-accent-muted': 'rgba(56, 139, 253, 0.3)',
      '--hd-accent-subtle': 'rgba(56, 139, 253, 0.1)',
      '--hd-success': '#3fb950',
      '--hd-danger': '#f85149',
      '--hd-warning': '#d29922',
      '--hd-cyan': '#39d2c0'
    }
  },
  {
    key: 'github-light',
    name: 'GitHub Light',
    family: 'github',
    appearance: 'light',
    tokens: {
      '--hd-bg': '#ffffff',
      '--hd-fg': '#1f2328',
      '--hd-fg-muted': '#656d76',
      '--hd-fg-subtle': '#8c959f',
      '--hd-border': '#d0d7de',
      '--hd-border-subtle': '#e8ebef',
      '--hd-surface': '#f6f8fa',
      '--hd-surface-raised': '#ffffff',
      '--hd-surface-active': '#eaeef2',
      '--hd-accent': 'rgba(9, 105, 218, 0.8)',
      '--hd-accent-solid': '#0969da',
      '--hd-accent-muted': 'rgba(9, 105, 218, 0.2)',
      '--hd-accent-subtle': 'rgba(9, 105, 218, 0.08)',
      '--hd-success': '#1a7f37',
      '--hd-danger': '#cf222e',
      '--hd-warning': '#9a6700',
      '--hd-cyan': '#0550ae'
    }
  },

  // ── Catppuccin ──
  {
    key: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    family: 'catppuccin',
    appearance: 'dark',
    tokens: {
      '--hd-bg': '#1e1e2e',
      '--hd-fg': '#cdd6f4',
      '--hd-fg-muted': '#a6adc8',
      '--hd-fg-subtle': '#6c7086',
      '--hd-border': '#45475a',
      '--hd-border-subtle': '#313244',
      '--hd-surface': '#181825',
      '--hd-surface-raised': '#313244',
      '--hd-surface-active': '#11111b',
      '--hd-accent': 'rgba(137, 180, 250, 0.8)',
      '--hd-accent-solid': '#89b4fa',
      '--hd-accent-muted': 'rgba(137, 180, 250, 0.3)',
      '--hd-accent-subtle': 'rgba(137, 180, 250, 0.12)',
      '--hd-success': '#a6e3a1',
      '--hd-danger': '#f38ba8',
      '--hd-warning': '#f9e2af',
      '--hd-cyan': '#94e2d5'
    }
  },
  {
    key: 'catppuccin-latte',
    name: 'Catppuccin Latte',
    family: 'catppuccin',
    appearance: 'light',
    tokens: {
      '--hd-bg': '#eff1f5',
      '--hd-fg': '#4c4f69',
      '--hd-fg-muted': '#6c6f85',
      '--hd-fg-subtle': '#9ca0b0',
      '--hd-border': '#ccd0da',
      '--hd-border-subtle': '#dce0e8',
      '--hd-surface': '#e6e9ef',
      '--hd-surface-raised': '#ffffff',
      '--hd-surface-active': '#ccd0da',
      '--hd-accent': 'rgba(30, 102, 245, 0.8)',
      '--hd-accent-solid': '#1e66f5',
      '--hd-accent-muted': 'rgba(30, 102, 245, 0.2)',
      '--hd-accent-subtle': 'rgba(30, 102, 245, 0.08)',
      '--hd-success': '#40a02b',
      '--hd-danger': '#d20f39',
      '--hd-warning': '#df8e1d',
      '--hd-cyan': '#179299'
    }
  },
  {
    key: 'catppuccin-frappe',
    name: 'Catppuccin Frappe',
    family: 'catppuccin',
    appearance: 'dark',
    tokens: {
      '--hd-bg': '#303446',
      '--hd-fg': '#c6d0f5',
      '--hd-fg-muted': '#a5adce',
      '--hd-fg-subtle': '#737994',
      '--hd-border': '#51576d',
      '--hd-border-subtle': '#414559',
      '--hd-surface': '#292c3c',
      '--hd-surface-raised': '#414559',
      '--hd-surface-active': '#232634',
      '--hd-accent': 'rgba(140, 170, 238, 0.8)',
      '--hd-accent-solid': '#8caaee',
      '--hd-accent-muted': 'rgba(140, 170, 238, 0.3)',
      '--hd-accent-subtle': 'rgba(140, 170, 238, 0.12)',
      '--hd-success': '#a6d189',
      '--hd-danger': '#e78284',
      '--hd-warning': '#e5c890',
      '--hd-cyan': '#81c8be'
    }
  },
  {
    key: 'catppuccin-macchiato',
    name: 'Catppuccin Macchiato',
    family: 'catppuccin',
    appearance: 'dark',
    tokens: {
      '--hd-bg': '#24273a',
      '--hd-fg': '#cad3f5',
      '--hd-fg-muted': '#a5adcb',
      '--hd-fg-subtle': '#6e738d',
      '--hd-border': '#494d64',
      '--hd-border-subtle': '#363a4f',
      '--hd-surface': '#1e2030',
      '--hd-surface-raised': '#363a4f',
      '--hd-surface-active': '#181926',
      '--hd-accent': 'rgba(138, 173, 244, 0.8)',
      '--hd-accent-solid': '#8aadf4',
      '--hd-accent-muted': 'rgba(138, 173, 244, 0.3)',
      '--hd-accent-subtle': 'rgba(138, 173, 244, 0.12)',
      '--hd-success': '#a6da95',
      '--hd-danger': '#ed8796',
      '--hd-warning': '#eed49f',
      '--hd-cyan': '#8bd5ca'
    }
  }
];

/* ── Theme families ── */

export function getThemeFamilies(): ThemeFamily[] {
  const familyMap = new Map<string, ThemeDefinition[]>();
  const familyLabels: Record<string, string> = {
    rorschach: 'Rorschach',
    github: 'GitHub',
    catppuccin: 'Catppuccin'
  };

  for (const theme of THEMES) {
    const existing = familyMap.get(theme.family) ?? [];
    existing.push(theme);
    familyMap.set(theme.family, existing);
  }

  return Array.from(familyMap.entries()).map(([id, themes]) => ({
    id,
    label: familyLabels[id] ?? id,
    themes
  }));
}

/* ── Legacy token mapping ── */

const LEGACY_ALIAS_MAP: Record<string, string> = {
  '--ink-900': '--hd-fg',
  '--ink-700': '--hd-fg-muted',
  '--ink-500': '--hd-fg-subtle',
  '--line-300': '--hd-border',
  '--line-200': '--hd-border',
  '--line-100': '--hd-border-subtle',
  '--surface-900': '--hd-bg',
  '--surface-100': '--hd-surface',
  '--surface-50': '--hd-surface-raised',
  '--accent-700': '--hd-accent-solid',
  '--accent-500': '--hd-accent-solid',
  '--accent-100': '--hd-accent-subtle',
  '--danger-600': '--hd-danger',
  '--danger-100': '--hd-danger',
  '--surface-overlay': '--hd-bg',
  '--surface-panel': '--hd-surface',
  '--surface-panel-strong': '--hd-surface-raised',
  '--surface-panel-muted': '--hd-surface',
  '--editor-bg': '--hd-bg',
  '--editor-selection-bg': '--hd-accent-muted',
  '--editor-selection-fg': '--hd-fg',
  '--interactive-hover': '--hd-accent-subtle',
  '--tab-active-border': '--hd-cyan',
  '--tab-active-bg': '--hd-accent-subtle'
};

/* ── Engine ── */

const themesByKey = new Map(THEMES.map((theme) => [theme.key, theme]));

function defaultThemeWarningLogger(warning: ThemeWarning): void {
  console.warn(THEME_FALLBACK_EVENT, warning);
}

function defaultThemeTarget(): ThemeTarget | null {
  if (typeof document === 'undefined') {
    return null;
  }

  return document.documentElement;
}

function resolveTheme(
  requestedKey: string | undefined | null,
  logger: ThemeWarningLogger,
  registry?: ThemeRegistry | null
): ThemeDefinition {
  const fallbackTheme = themesByKey.get(SAFE_DEFAULT_THEME_KEY) ?? THEMES[0];
  const normalizedKey = requestedKey?.trim() ?? '';
  const allThemes = registry ? registry.getAllThemes() : [...THEMES];

  if (normalizedKey.length === 0) {
    logger({
      event: THEME_FALLBACK_EVENT,
      requestedKey: requestedKey ?? null,
      fallbackKey: fallbackTheme.key,
      reason: 'missing-key',
      availableKeys: allThemes.map((theme) => theme.key)
    });

    return fallbackTheme;
  }

  const theme = registry
    ? registry.getThemeByKey(normalizedKey)
    : themesByKey.get(normalizedKey) ?? null;

  if (!theme) {
    logger({
      event: THEME_FALLBACK_EVENT,
      requestedKey: normalizedKey,
      fallbackKey: fallbackTheme.key,
      reason: 'unknown-key',
      availableKeys: allThemes.map((entry) => entry.key)
    });

    return fallbackTheme;
  }

  return theme;
}

export function getThemeByKey(key: string): ThemeDefinition | null {
  return themesByKey.get(key) ?? null;
}

export function getDefaultThemeKey(prefersDark: boolean): string {
  return prefersDark ? DEFAULT_DARK_THEME_KEY : 'rorschach-light';
}

export function applyTheme(
  key: string | undefined | null,
  options: ApplyThemeOptions = {}
): ThemeDefinition {
  const logger = options.logger ?? defaultThemeWarningLogger;
  const theme = resolveTheme(key, logger, options.registry);
  const target = options.target ?? defaultThemeTarget();

  if (!target) {
    return theme;
  }

  // Apply --hd-* tokens
  for (const [token, value] of Object.entries(theme.tokens)) {
    target.style.setProperty(token, value);
  }

  // Apply legacy aliases (resolve from the theme's own tokens)
  for (const [legacyToken, hdToken] of Object.entries(LEGACY_ALIAS_MAP)) {
    const value = theme.tokens[hdToken];
    if (value) {
      target.style.setProperty(legacyToken, value);
    }
  }

  // Set data-theme for CSS selectors that need appearance context
  target.setAttribute?.('data-theme', theme.appearance);

  return theme;
}
