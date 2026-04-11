// @vitest-environment jsdom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it } from 'vitest';
import { SyntaxCodeBlock } from './index';

function createCodeEditor(content: string): Editor {
  const mountPoint = document.createElement('div');
  document.body.append(mountPoint);

  return new Editor({
    element: mountPoint,
    extensions: [StarterKit.configure({ codeBlock: false }), SyntaxCodeBlock],
    content
  });
}

describe('plugin-code-block node view', () => {
  it('shows an inline error state for unknown languages while preserving source text', () => {
    const editor = createCodeEditor('<pre><code class="language-unknownlang">const x = 1;</code></pre>');

    const errorNode = editor.view.dom.querySelector('.rorschach-code-block-error');
    const sourceNode = editor.view.dom.querySelector('.rorschach-code-block-fallback-code');

    expect(errorNode).toBeTruthy();
    expect(errorNode?.textContent ?? '').toContain('Unknown code language');
    expect(sourceNode?.textContent ?? '').toContain('const x = 1;');

    editor.destroy();
  });

  it('renders a language selector for fenced code blocks', () => {
    const editor = createCodeEditor('<pre><code class="language-ts">const x = 1;</code></pre>');

    const selector = editor.view.dom.querySelector('.rorschach-code-block-select');
    expect(selector).toBeTruthy();

    editor.destroy();
  });

  it('marks code block surfaces as spellcheck-disabled', () => {
    const editor = createCodeEditor('<pre><code class="language-ts">const misspelledd = 1;</code></pre>');

    const codeBlockContainer = editor.view.dom.querySelector('.rorschach-code-block-node');
    const fallbackCode = editor.view.dom.querySelector('.rorschach-code-block-fallback-code');

    expect(codeBlockContainer?.getAttribute('data-rorschach-spellcheck-skip')).toBe('true');
    expect(codeBlockContainer instanceof HTMLElement ? codeBlockContainer.spellcheck : null).toBe(false);
    expect(fallbackCode instanceof HTMLElement ? fallbackCode.spellcheck : null).toBe(false);

    editor.destroy();
  });
});
