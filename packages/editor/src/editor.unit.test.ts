// @vitest-environment jsdom

import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { createCoreMarkdownExtensions } from './extensions';

describe('core markdown TipTap configuration', () => {
  it('provides schema support for required CommonMark + GFM essentials', () => {
    const editor = new Editor({
      extensions: createCoreMarkdownExtensions(),
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph'
          }
        ]
      }
    });

    const schema = editor.schema;

    expect(schema.nodes.heading).toBeDefined();
    expect(schema.nodes.bulletList).toBeDefined();
    expect(schema.nodes.orderedList).toBeDefined();
    expect(schema.nodes.blockquote).toBeDefined();
    expect(schema.nodes.codeBlock).toBeDefined();
    expect(schema.nodes.image).toBeDefined();
    expect(schema.nodes.table).toBeDefined();
    expect(schema.nodes.tableRow).toBeDefined();
    expect(schema.nodes.tableHeader).toBeDefined();
    expect(schema.nodes.tableCell).toBeDefined();
    expect(schema.nodes.mermaidDiagram).toBeDefined();
    expect(schema.nodes.frontMatterBlock).toBeDefined();

    expect(schema.marks.bold).toBeDefined();
    expect(schema.marks.italic).toBeDefined();
    expect(schema.marks.link).toBeDefined();
    expect(schema.marks.code).toBeDefined();

    editor.destroy();
  });
});
