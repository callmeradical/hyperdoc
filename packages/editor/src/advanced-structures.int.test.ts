// @vitest-environment jsdom

import { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { moveTableColumn } from '@tiptap/pm/tables';
import { describe, expect, it } from 'vitest';
import { createCoreMarkdownExtensions } from './extensions';
import { editorStateToMarkdown, markdownToEditorState } from './markdown';

function selectFirstTableCell(editor: Editor): void {
  let cellPosition: number | null = null;

  editor.state.doc.descendants((node, position) => {
    if (node.type.name !== 'tableCell' && node.type.name !== 'tableHeader') {
      return true;
    }

    cellPosition = position + 1;
    return false;
  });

  if (cellPosition === null) {
    throw new Error('Expected a table cell in the current editor document.');
  }

  const selection = TextSelection.near(editor.state.doc.resolve(cellPosition));
  editor.view.dispatch(editor.state.tr.setSelection(selection));
}

describe('advanced markdown structures', () => {
  it('roundtrips front matter and mermaid while supporting table edit operations', () => {
    const fixture = [
      '---',
      'title: rorschach.md Architecture',
      'tags: [docs, diagrams]',
      '---',
      '',
      '# Architecture',
      '',
      '```mermaid',
      'flowchart LR',
      'A-->B',
      '```',
      '',
      '| Name | Value |',
      '| --- | --- |',
      '| Alpha | 1 |',
      '| Beta | 2 |'
    ].join('\n');

    const initialState = markdownToEditorState(fixture);
    expect(initialState.isSourceFallback).toBe(false);
    expect(initialState.parseErrors).toEqual([]);

    const editor = new Editor({
      extensions: createCoreMarkdownExtensions(),
      content: initialState.content
    });

    selectFirstTableCell(editor);
    expect(editor.commands.addRowAfter()).toBe(true);

    selectFirstTableCell(editor);
    expect(editor.commands.deleteRow()).toBe(true);

    selectFirstTableCell(editor);
    expect(editor.commands.addColumnAfter()).toBe(true);

    selectFirstTableCell(editor);
    expect(editor.commands.deleteColumn()).toBe(true);

    selectFirstTableCell(editor);
    expect(moveTableColumn({ from: 0, to: 1, select: true })(editor.state, editor.view.dispatch)).toBe(true);

    const output = editorStateToMarkdown(editor.getJSON());

    expect(output).toContain('---\ntitle: rorschach.md Architecture\ntags: [docs, diagrams]\n---');
    expect(output).toContain('```mermaid\nflowchart LR\nA-->B\n```');
    expect(output).toMatch(/\|\s*Value\s*\|\s*Name\s*\|/);
    expect(output).toMatch(/\|\s*1\s*\|\s*Alpha\s*\|/);

    editor.destroy();
  });

  it('returns recoverable parse errors for malformed front matter and invalid mermaid syntax', () => {
    const malformedFrontMatter = ['---', 'title: [broken', '---', '', '# Broken'].join('\n');
    const malformedState = markdownToEditorState(malformedFrontMatter);

    expect(malformedState.isSourceFallback).toBe(true);
    expect(malformedState.parseErrors[0]).toContain('Malformed YAML front matter');
    expect(editorStateToMarkdown(malformedState.content)).toBe(malformedFrontMatter);

    const invalidMermaid = ['# Broken Diagram', '', '```mermaid', 'not-a-real-diagram', '```'].join('\n');
    const invalidMermaidState = markdownToEditorState(invalidMermaid);

    expect(invalidMermaidState.isSourceFallback).toBe(true);
    expect(invalidMermaidState.parseErrors[0]).toContain('Mermaid block 1');
    expect(editorStateToMarkdown(invalidMermaidState.content)).toBe(invalidMermaid);
  });
});
