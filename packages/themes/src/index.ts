export interface ThemeDefinition {
  key: string;
  name: string;
  appearance: 'light' | 'dark';
  tokens: Record<string, string>;
}

export type ThemeWarningReason = 'missing-key' | 'unknown-key';

export interface ThemeWarning {
  event: 'hyperdoc.theme.fallback';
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
}

export const SAFE_DEFAULT_THEME_KEY = 'cadmium-light';
export const DEFAULT_DARK_THEME_KEY = 'one-dark';

const THEME_FALLBACK_EVENT = 'hyperdoc.theme.fallback';

export const THEMES: readonly ThemeDefinition[] = [
  {
    key: 'cadmium-light',
    name: 'Cadmium Light',
    appearance: 'light',
    tokens: {
      '--ink-900': '#111a24',
      '--ink-700': '#2b3947',
      '--ink-500': '#506477',
      '--line-300': '#bac8d4',
      '--line-200': '#d6e0e8',
      '--line-100': '#e8edf2',
      '--surface-900': '#14212b',
      '--surface-100': '#f6f8fb',
      '--surface-50': '#fbfcfe',
      '--accent-700': '#0f7a68',
      '--accent-500': '#12a085',
      '--accent-100': '#d9f4ee',
      '--danger-600': '#ad2a40',
      '--danger-100': '#fce9ec',
      '--app-bg-radial-start': '#e7f1ff',
      '--app-bg-radial-end': 'transparent',
      '--app-bg-radial-secondary-start': '#eafdf8',
      '--app-bg-radial-secondary-end': 'transparent',
      '--app-bg-linear-top': '#f8fbfd',
      '--app-bg-linear-bottom': '#edf2f7',
      '--surface-overlay': 'rgba(255, 255, 255, 0.9)',
      '--surface-panel': 'rgba(255, 255, 255, 0.95)',
      '--surface-panel-strong': '#ffffff',
      '--surface-panel-muted': '#f4fbf8',
      '--editor-bg': '#ffffff',
      '--editor-selection-bg': '#b8ece1',
      '--editor-selection-fg': '#0d2f2a',
      '--interactive-hover': 'rgba(15, 122, 104, 0.12)',
      '--tab-active-border': '#8fd8cb',
      '--tab-active-bg': '#eefaf7'
    }
  },
  {
    key: 'paper-light',
    name: 'Paper Light',
    appearance: 'light',
    tokens: {
      '--ink-900': '#2a2218',
      '--ink-700': '#4d3f2d',
      '--ink-500': '#7f6d59',
      '--line-300': '#c8baa8',
      '--line-200': '#ddd3c6',
      '--line-100': '#ebe3d7',
      '--surface-900': '#3c3226',
      '--surface-100': '#f7f1e6',
      '--surface-50': '#fdfaf3',
      '--accent-700': '#7a5c2a',
      '--accent-500': '#a57a37',
      '--accent-100': '#f2e4c7',
      '--danger-600': '#9f3a34',
      '--danger-100': '#fae4de',
      '--app-bg-radial-start': '#efe5d1',
      '--app-bg-radial-end': 'transparent',
      '--app-bg-radial-secondary-start': '#f5f0e7',
      '--app-bg-radial-secondary-end': 'transparent',
      '--app-bg-linear-top': '#fbf7ef',
      '--app-bg-linear-bottom': '#f1e8da',
      '--surface-overlay': 'rgba(255, 252, 246, 0.92)',
      '--surface-panel': 'rgba(255, 252, 246, 0.95)',
      '--surface-panel-strong': '#fffdf8',
      '--surface-panel-muted': '#f7f0df',
      '--editor-bg': '#fffdf7',
      '--editor-selection-bg': '#f2d8a1',
      '--editor-selection-fg': '#3d2d14',
      '--interactive-hover': 'rgba(122, 92, 42, 0.14)',
      '--tab-active-border': '#dcbf89',
      '--tab-active-bg': '#f8eedb'
    }
  },
  {
    key: 'solarized-light',
    name: 'Solarized Light',
    appearance: 'light',
    tokens: {
      '--ink-900': '#163441',
      '--ink-700': '#32515c',
      '--ink-500': '#4b6c78',
      '--line-300': '#9db4bc',
      '--line-200': '#bfd0d5',
      '--line-100': '#d9e4e7',
      '--surface-900': '#0f2b36',
      '--surface-100': '#eff5f6',
      '--surface-50': '#f9fcfc',
      '--accent-700': '#207a94',
      '--accent-500': '#2d9dbd',
      '--accent-100': '#d7ecf2',
      '--danger-600': '#a9434b',
      '--danger-100': '#f8e7e8',
      '--app-bg-radial-start': '#dbeaf0',
      '--app-bg-radial-end': 'transparent',
      '--app-bg-radial-secondary-start': '#edf7f7',
      '--app-bg-radial-secondary-end': 'transparent',
      '--app-bg-linear-top': '#f4f8f9',
      '--app-bg-linear-bottom': '#e5eef1',
      '--surface-overlay': 'rgba(247, 251, 252, 0.92)',
      '--surface-panel': 'rgba(247, 251, 252, 0.95)',
      '--surface-panel-strong': '#fcfefe',
      '--surface-panel-muted': '#e9f3f6',
      '--editor-bg': '#fbffff',
      '--editor-selection-bg': '#b7dde8',
      '--editor-selection-fg': '#143646',
      '--interactive-hover': 'rgba(32, 122, 148, 0.16)',
      '--tab-active-border': '#8fc7d8',
      '--tab-active-bg': '#e7f3f7'
    }
  },
  {
    key: 'one-dark',
    name: 'One Dark',
    appearance: 'dark',
    tokens: {
      '--ink-900': '#e6edf3',
      '--ink-700': '#c4d0da',
      '--ink-500': '#9db0c0',
      '--line-300': '#4e5f70',
      '--line-200': '#3e4e5f',
      '--line-100': '#2f3e4f',
      '--surface-900': '#0f1722',
      '--surface-100': '#1a2330',
      '--surface-50': '#202b39',
      '--accent-700': '#5ec7b8',
      '--accent-500': '#76e0d2',
      '--accent-100': '#1f3c3a',
      '--danger-600': '#ff9aa8',
      '--danger-100': '#49232a',
      '--app-bg-radial-start': '#1d2531',
      '--app-bg-radial-end': 'transparent',
      '--app-bg-radial-secondary-start': '#1a2f2b',
      '--app-bg-radial-secondary-end': 'transparent',
      '--app-bg-linear-top': '#131a24',
      '--app-bg-linear-bottom': '#0b111a',
      '--surface-overlay': 'rgba(24, 32, 44, 0.92)',
      '--surface-panel': 'rgba(23, 31, 43, 0.95)',
      '--surface-panel-strong': '#1f2a3a',
      '--surface-panel-muted': '#203142',
      '--editor-bg': '#1b2533',
      '--editor-selection-bg': '#3e5f82',
      '--editor-selection-fg': '#f1f7ff',
      '--interactive-hover': 'rgba(118, 224, 210, 0.2)',
      '--tab-active-border': '#6a95bf',
      '--tab-active-bg': '#24364b'
    }
  },
  {
    key: 'graphite-dark',
    name: 'Graphite Dark',
    appearance: 'dark',
    tokens: {
      '--ink-900': '#eaedf0',
      '--ink-700': '#c8ced5',
      '--ink-500': '#a4adb8',
      '--line-300': '#55606f',
      '--line-200': '#424c5b',
      '--line-100': '#353f4d',
      '--surface-900': '#121418',
      '--surface-100': '#1f242d',
      '--surface-50': '#252b35',
      '--accent-700': '#84b6ff',
      '--accent-500': '#a0c9ff',
      '--accent-100': '#24344e',
      '--danger-600': '#f0a4af',
      '--danger-100': '#4a2a31',
      '--app-bg-radial-start': '#20242d',
      '--app-bg-radial-end': 'transparent',
      '--app-bg-radial-secondary-start': '#1b1f27',
      '--app-bg-radial-secondary-end': 'transparent',
      '--app-bg-linear-top': '#171b22',
      '--app-bg-linear-bottom': '#0e1117',
      '--surface-overlay': 'rgba(30, 35, 43, 0.92)',
      '--surface-panel': 'rgba(32, 38, 47, 0.95)',
      '--surface-panel-strong': '#2a303b',
      '--surface-panel-muted': '#2a3240',
      '--editor-bg': '#212833',
      '--editor-selection-bg': '#51627c',
      '--editor-selection-fg': '#f2f6ff',
      '--interactive-hover': 'rgba(132, 182, 255, 0.2)',
      '--tab-active-border': '#7c96b9',
      '--tab-active-bg': '#2c394c'
    }
  },
  {
    key: 'forest-night',
    name: 'Forest Night',
    appearance: 'dark',
    tokens: {
      '--ink-900': '#e2efe7',
      '--ink-700': '#c0d4c6',
      '--ink-500': '#94b29d',
      '--line-300': '#496456',
      '--line-200': '#3a5045',
      '--line-100': '#2d4138',
      '--surface-900': '#0d1b15',
      '--surface-100': '#152620',
      '--surface-50': '#1d332b',
      '--accent-700': '#69d39f',
      '--accent-500': '#88e6b5',
      '--accent-100': '#1e4234',
      '--danger-600': '#f2a694',
      '--danger-100': '#4f2d26',
      '--app-bg-radial-start': '#193328',
      '--app-bg-radial-end': 'transparent',
      '--app-bg-radial-secondary-start': '#1b2f26',
      '--app-bg-radial-secondary-end': 'transparent',
      '--app-bg-linear-top': '#11231b',
      '--app-bg-linear-bottom': '#091610',
      '--surface-overlay': 'rgba(19, 36, 29, 0.92)',
      '--surface-panel': 'rgba(20, 39, 31, 0.95)',
      '--surface-panel-strong': '#214234',
      '--surface-panel-muted': '#25483a',
      '--editor-bg': '#1b3328',
      '--editor-selection-bg': '#3f6a52',
      '--editor-selection-fg': '#edfef3',
      '--interactive-hover': 'rgba(105, 211, 159, 0.22)',
      '--tab-active-border': '#6dae8c',
      '--tab-active-bg': '#29503f'
    }
  }
];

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
  logger: ThemeWarningLogger
): ThemeDefinition {
  const fallbackTheme = themesByKey.get(SAFE_DEFAULT_THEME_KEY) ?? THEMES[0];
  const normalizedKey = requestedKey?.trim() ?? '';

  if (normalizedKey.length === 0) {
    logger({
      event: THEME_FALLBACK_EVENT,
      requestedKey: requestedKey ?? null,
      fallbackKey: fallbackTheme.key,
      reason: 'missing-key',
      availableKeys: THEMES.map((theme) => theme.key)
    });

    return fallbackTheme;
  }

  const theme = themesByKey.get(normalizedKey);
  if (!theme) {
    logger({
      event: THEME_FALLBACK_EVENT,
      requestedKey: normalizedKey,
      fallbackKey: fallbackTheme.key,
      reason: 'unknown-key',
      availableKeys: THEMES.map((entry) => entry.key)
    });

    return fallbackTheme;
  }

  return theme;
}

export function getThemeByKey(key: string): ThemeDefinition | null {
  return themesByKey.get(key) ?? null;
}

export function getDefaultThemeKey(prefersDark: boolean): string {
  return prefersDark ? DEFAULT_DARK_THEME_KEY : SAFE_DEFAULT_THEME_KEY;
}

export function applyTheme(
  key: string | undefined | null,
  options: ApplyThemeOptions = {}
): ThemeDefinition {
  const logger = options.logger ?? defaultThemeWarningLogger;
  const theme = resolveTheme(key, logger);
  const target = options.target ?? defaultThemeTarget();

  if (!target) {
    return theme;
  }

  for (const [token, value] of Object.entries(theme.tokens)) {
    target.style.setProperty(token, value);
  }

  target.setAttribute?.('data-theme', theme.key);

  return theme;
}
