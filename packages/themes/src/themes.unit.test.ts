import { describe, expect, it, vi } from 'vitest';
import {
  applyTheme,
  getDefaultThemeKey,
  getThemeByKey,
  SAFE_DEFAULT_THEME_KEY,
  THEMES
} from './index';

describe('theme engine', () => {
  it('defines six named presets', () => {
    expect(THEMES).toHaveLength(6);
    expect(THEMES.map((theme) => theme.name)).toEqual([
      'Cadmium Light',
      'Paper Light',
      'Solarized Light',
      'One Dark',
      'Graphite Dark',
      'Forest Night'
    ]);
  });

  it('applies a configured theme key to runtime target', () => {
    const tokenMap: Record<string, string> = {};
    const attributes: Record<string, string> = {};

    const theme = applyTheme('one-dark', {
      target: {
        style: {
          setProperty(name: string, value: string) {
            tokenMap[name] = value;
          }
        },
        setAttribute(name: string, value: string) {
          attributes[name] = value;
        }
      }
    });

    expect(theme.name).toBe('One Dark');
    expect(attributes['data-theme']).toBe('one-dark');
    expect(tokenMap['--editor-bg']).toBe('#1b2533');
  });

  it('falls back to safe default and logs structured warning for invalid key', () => {
    const logger = vi.fn();

    const theme = applyTheme('unknown-theme', { logger });

    expect(theme.key).toBe(SAFE_DEFAULT_THEME_KEY);
    expect(logger).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'hyperdoc.theme.fallback',
        requestedKey: 'unknown-theme',
        fallbackKey: SAFE_DEFAULT_THEME_KEY,
        reason: 'unknown-key'
      })
    );
  });

  it('falls back to safe default and logs structured warning for missing key', () => {
    const logger = vi.fn();

    const theme = applyTheme(undefined, { logger });

    expect(theme.key).toBe(SAFE_DEFAULT_THEME_KEY);
    expect(logger).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'hyperdoc.theme.fallback',
        requestedKey: null,
        fallbackKey: SAFE_DEFAULT_THEME_KEY,
        reason: 'missing-key'
      })
    );
  });

  it('returns default key from OS preference', () => {
    expect(getDefaultThemeKey(true)).toBe('one-dark');
    expect(getDefaultThemeKey(false)).toBe('cadmium-light');
  });

  it('looks up themes by key', () => {
    expect(getThemeByKey('cadmium-light')?.name).toBe('Cadmium Light');
    expect(getThemeByKey('does-not-exist')).toBeNull();
  });
});
