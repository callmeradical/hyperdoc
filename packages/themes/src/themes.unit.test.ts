import { describe, expect, it } from 'vitest';
import { applyTheme } from './index';

describe('applyTheme', () => {
  it('returns configured theme by key', () => {
    expect(applyTheme('cadmium-light').name).toBe('Cadmium Light');
  });

  it('falls back to default theme', () => {
    expect(applyTheme('unknown').key).toBe('cadmium-light');
  });
});
