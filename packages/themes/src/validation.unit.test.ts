import { describe, expect, it } from 'vitest';
import { validateThemeDefinition } from './validation';

describe('validateThemeDefinition', () => {
  const validTheme = {
    key: 'my-custom-dark',
    name: 'My Custom Dark',
    family: 'custom',
    appearance: 'dark' as const,
    tokens: {
      '--hd-bg': '#1a1a2e',
      '--hd-fg': '#eaeaea',
      '--hd-fg-muted': '#aaaaaa',
      '--hd-fg-subtle': '#777777',
      '--hd-border': '#333333',
      '--hd-border-subtle': '#222222',
      '--hd-surface': '#16213e',
      '--hd-surface-raised': '#1a1a2e',
      '--hd-surface-active': '#0f3460',
      '--hd-accent': 'rgba(83, 52, 131, 0.8)',
      '--hd-accent-solid': '#533483',
      '--hd-accent-muted': 'rgba(83, 52, 131, 0.3)',
      '--hd-accent-subtle': 'rgba(83, 52, 131, 0.12)',
      '--hd-success': '#50e3c2',
      '--hd-danger': '#fe354e',
      '--hd-warning': '#fffa72',
      '--hd-cyan': '#0097A9',
    },
  };

  it('accepts a valid theme definition', () => {
    const result = validateThemeDefinition(validTheme);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('rejects missing required fields', () => {
    const result = validateThemeDefinition({ tokens: validTheme.tokens });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('"key"'),
        expect.stringContaining('"name"'),
        expect.stringContaining('"family"'),
        expect.stringContaining('"appearance"'),
      ])
    );
  });

  it('reports missing tokens by name', () => {
    const partialTokens = { ...validTheme.tokens };
    delete (partialTokens as Record<string, string>)['--hd-success'];
    delete (partialTokens as Record<string, string>)['--hd-danger'];
    const result = validateThemeDefinition({ ...validTheme, tokens: partialTokens });
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain('--hd-success');
    expect(result.errors[0]).toContain('--hd-danger');
  });

  it('warns about unknown extra tokens', () => {
    const extendedTokens = { ...validTheme.tokens, '--custom-foo': '#ff0000' };
    const result = validateThemeDefinition({ ...validTheme, tokens: extendedTokens });
    expect(result.valid).toBe(true);
    expect(result.warnings).toEqual(
      expect.arrayContaining([expect.stringContaining('--custom-foo')])
    );
  });

  it('rejects non-object input', () => {
    expect(validateThemeDefinition(null).valid).toBe(false);
    expect(validateThemeDefinition('string').valid).toBe(false);
    expect(validateThemeDefinition(42).valid).toBe(false);
  });
});
