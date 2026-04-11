// @vitest-environment jsdom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it } from 'vitest';
import { BlockMath, InlineMath } from './index';

function createMathEditor(content: string): Editor {
  const mountPoint = document.createElement('div');
  document.body.append(mountPoint);

  return new Editor({
    element: mountPoint,
    extensions: [StarterKit.configure({ codeBlock: false }), InlineMath, BlockMath],
    content
  });
}

describe('plugin-math node views', () => {
  it('shows a non-destructive inline error state for invalid LaTeX', () => {
    const editor = createMathEditor(
      '<p><span data-rorschach-math-inline="true" data-latex="\\\\sqrt{"></span></p>'
    );

    const errorNode = editor.view.dom.querySelector('.rorschach-math-error');
    expect(errorNode).toBeTruthy();
    expect(errorNode?.textContent ?? '').toContain('Invalid LaTeX');
    expect(errorNode?.textContent ?? '').toContain('\\sqrt{');

    editor.destroy();
  });

  it('shows a non-destructive block error state for invalid LaTeX', () => {
    const editor = createMathEditor(
      '<div data-rorschach-math-block="true" data-latex="\\\\frac{"></div>'
    );

    const errorNode = editor.view.dom.querySelector('.rorschach-math-node-block.rorschach-math-error');
    expect(errorNode).toBeTruthy();
    expect(errorNode?.textContent ?? '').toContain('Invalid LaTeX');
    expect(errorNode?.textContent ?? '').toContain('\\frac{');

    editor.destroy();
  });
});
