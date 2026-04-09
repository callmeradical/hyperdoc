import { describe, expect, it } from 'vitest';
import {
  isMarkdownEditorMode,
  resolveEditorModePreference,
  SAFE_DEFAULT_EDITOR_MODE
} from './editorModes';

describe('editor mode preferences', () => {
  it('accepts supported mode values', () => {
    expect(isMarkdownEditorMode('visual')).toBe(true);
    expect(isMarkdownEditorMode('source')).toBe(true);
    expect(isMarkdownEditorMode('typewriter')).toBe(true);
    expect(isMarkdownEditorMode('focus')).toBe(true);

    const resolved = resolveEditorModePreference('typewriter');
    expect(resolved.mode).toBe('typewriter');
    expect(resolved.invalidValue).toBeNull();
  });

  it('falls back to visual when no persisted value exists', () => {
    const resolved = resolveEditorModePreference(undefined);
    expect(resolved.mode).toBe(SAFE_DEFAULT_EDITOR_MODE);
    expect(resolved.invalidValue).toBeNull();
  });

  it('falls back to visual and reports unsupported persisted values', () => {
    const resolved = resolveEditorModePreference('zen-mode');
    expect(resolved.mode).toBe('visual');
    expect(resolved.invalidValue).toBe('zen-mode');
  });
});
