import { describe, expect, it, vi } from 'vitest';
import {
  applyTheme,
  getDefaultThemeKey,
  getThemeByKey,
  getThemeFamilies,
  SAFE_DEFAULT_THEME_KEY,
  THEMES
} from './index';

describe('theme engine', () => {
  it('defines named theme presets', () => {
    expect(THEMES.length).toBeGreaterThanOrEqual(8);
    expect(THEMES.map((theme) => theme.key)).toContain('rorschach-dark');
    expect(THEMES.map((theme) => theme.key)).toContain('rorschach-light');
    expect(THEMES.map((theme) => theme.key)).toContain('github-dark');
    expect(THEMES.map((theme) => theme.key)).toContain('github-light');
    expect(THEMES.map((theme) => theme.key)).toContain('catppuccin-mocha');
  });

  it('groups themes into families', () => {
    const families = getThemeFamilies();
    expect(families.map((f) => f.id)).toEqual(['rorschach', 'github', 'catppuccin']);
    expect(families[0].themes).toHaveLength(2);
    expect(families[2].themes.length).toBeGreaterThanOrEqual(2);
  });

  it('applies --hd-* tokens to runtime target', () => {
    const tokenMap: Record<string, string> = {};
    const attributes: Record<string, string> = {};

    const theme = applyTheme('rorschach-dark', {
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

    expect(theme.name).toBe('Rorschach Dark');
    expect(attributes['data-theme']).toBe('dark');
    expect(tokenMap['--hd-bg']).toBe('#000000');
    expect(tokenMap['--hd-fg']).toBe('#ffffff');
    // Legacy aliases should also be set
    expect(tokenMap['--ink-900']).toBe('#ffffff');
    expect(tokenMap['--editor-bg']).toBe('#000000');
  });

  it('applies github theme tokens', () => {
    const tokenMap: Record<string, string> = {};

    applyTheme('github-dark', {
      target: {
        style: {
          setProperty(name: string, value: string) {
            tokenMap[name] = value;
          }
        }
      }
    });

    expect(tokenMap['--hd-bg']).toBe('#0d1117');
    expect(tokenMap['--hd-accent-solid']).toBe('#388bfd');
  });

  it('falls back to safe default and logs structured warning for invalid key', () => {
    const logger = vi.fn();

    const theme = applyTheme('unknown-theme', { logger });

    expect(theme.key).toBe(SAFE_DEFAULT_THEME_KEY);
    expect(logger).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'rorschach.theme.fallback',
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
        event: 'rorschach.theme.fallback',
        requestedKey: null,
        fallbackKey: SAFE_DEFAULT_THEME_KEY,
        reason: 'missing-key'
      })
    );
  });

  it('returns default key from OS preference', () => {
    expect(getDefaultThemeKey(true)).toBe('rorschach-dark');
    expect(getDefaultThemeKey(false)).toBe('rorschach-light');
  });

  it('looks up themes by key', () => {
    expect(getThemeByKey('rorschach-dark')?.name).toBe('Rorschach Dark');
    expect(getThemeByKey('catppuccin-mocha')?.name).toBe('Catppuccin Mocha');
    expect(getThemeByKey('does-not-exist')).toBeNull();
  });
});
