import { describe, expect, it } from 'vitest';
import { createEditorDescriptor } from './index';

describe('createEditorDescriptor', () => {
  it('prefixes the descriptor with editor:', () => {
    expect(createEditorDescriptor('/welcome')).toBe('editor:/welcome');
  });
});
