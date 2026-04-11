// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import {
  FrontMatterBlock,
  createFrontMatterHtml,
  createFrontMatterPlugin,
  extractDocumentFrontMatter
} from './index';

describe('plugin-frontmatter', () => {
  it('extracts valid front matter from the top of the document', () => {
    const markdown = ['---', 'title: rorschach.md', 'tags: [editor, docs]', '---', '', '# Hello'].join('\n');

    const extracted = extractDocumentFrontMatter(markdown);

    expect(extracted.kind).toBe('valid');
    if (extracted.kind === 'valid') {
      expect(extracted.raw).toContain('title: rorschach.md');
      expect(extracted.body).toBe('\n# Hello');
    }
  });

  it('returns a recoverable error for malformed front matter', () => {
    const malformed = ['---', 'title: [rorschach.md', '---', '', '# Hello'].join('\n');

    const extracted = extractDocumentFrontMatter(malformed);

    expect(extracted.kind).toBe('invalid');
    if (extracted.kind === 'invalid') {
      expect(extracted.errorMessage).toContain('Malformed YAML front matter');
      expect(extracted.body).toBe(malformed);
    }
  });

  it('creates front matter placeholder html for markdown parsing', () => {
    const placeholder = createFrontMatterHtml('title: rorschach.md');

    expect(placeholder).toContain('data-rorschach-frontmatter="true"');
    expect(placeholder).toContain('data-frontmatter-raw="title%3A%20rorschach.md"');
  });

  it('registers front matter plugin metadata and extension', () => {
    const plugin = createFrontMatterPlugin();

    expect(plugin.name).toBe('plugin-frontmatter');
    expect(plugin.extensions?.map((extension) => extension.name)).toContain('frontMatterBlock');
    expect(FrontMatterBlock.name).toBe('frontMatterBlock');
  });
});
