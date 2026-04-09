export interface ThemeDefinition {
  name: string;
  key: string;
}

const THEMES: ThemeDefinition[] = [
  { key: 'cadmium-light', name: 'Cadmium Light' },
  { key: 'graphite-dark', name: 'Graphite Dark' }
];

export function applyTheme(key: string): ThemeDefinition {
  const theme = THEMES.find((item) => item.key === key);
  if (!theme) {
    return THEMES[0];
  }
  return theme;
}
