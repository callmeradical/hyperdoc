import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { editorStateToMarkdown, markdownToEditorState } from './markdown';

const currentDir = dirname(fileURLToPath(import.meta.url));
const fixtureDir = join(currentDir, 'fixtures');

function loadFixture(name: string): string {
  return readFileSync(join(fixtureDir, name), 'utf8').replace(/\r\n/g, '\n');
}

describe('markdown roundtrip conversion', () => {
  it('preserves semantics for supported headings, lists, fenced code, and tables', () => {
    const fixture = loadFixture('core-roundtrip.md');

    const editorState = markdownToEditorState(fixture);
    expect(editorState.isSourceFallback).toBe(false);

    const output = editorStateToMarkdown(editorState.content);
    const outputState = markdownToEditorState(output);

    expect(outputState.content).toEqual(editorState.content);
    expect(output).toContain('```');
    expect(output).toContain('| Name | Value |');
  });

  it('preserves unsupported syntax as source text', () => {
    const fixture = loadFixture('unsupported-footnote.md');

    const editorState = markdownToEditorState(fixture);
    expect(editorState.isSourceFallback).toBe(true);

    const output = editorStateToMarkdown(editorState.content);

    expect(output).toBe(fixture);
  });

  it('renders inline math and fenced TypeScript code while preserving markdown output', () => {
    const fixture = [
      '# Engineering Note',
      '',
      'Inline math: $E=mc^2$',
      '',
      '```ts',
      'const energy: number = 42;',
      '```'
    ].join('\n');

    const editorState = markdownToEditorState(fixture);
    expect(editorState.isSourceFallback).toBe(false);

    const output = editorStateToMarkdown(editorState.content);

    expect(output).toContain('$E=mc^2$');
    expect(output).toContain('```ts');
    expect(output).toContain('const energy: number = 42;');
  });
});
