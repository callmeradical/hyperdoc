import { describe, expect, it } from 'vitest';
import { readPublishFrontmatter, writePublishFrontmatter } from './publish-frontmatter';

describe('publish frontmatter', () => {
  it('returns defaults when no frontmatter exists', () => {
    const fm = readPublishFrontmatter('# My PRD\n\nContent here.');
    expect(fm.status).toBe('draft');
    expect(fm.publishTarget).toBeNull();
    expect(fm.publishFolder).toBe('docs/');
  });

  it('reads status and publish fields from frontmatter', () => {
    const md = '---\nstatus: in-review\npublish_target: ~/Dev/api\npublish_folder: prds/\n---\n\n# PRD';
    const fm = readPublishFrontmatter(md);
    expect(fm.status).toBe('in-review');
    expect(fm.publishTarget).toBe('~/Dev/api');
    expect(fm.publishFolder).toBe('prds/');
  });

  it('writes frontmatter to document without existing frontmatter', () => {
    const md = '# My PRD\n\nContent.';
    const updated = writePublishFrontmatter(md, { status: 'in-review', publishTarget: '/tmp/repo' });
    expect(updated).toContain('---\nstatus: in-review\npublish_target: /tmp/repo\n---');
    expect(updated).toContain('# My PRD');
  });

  it('updates existing frontmatter preserving non-publish fields', () => {
    const md = '---\ntitle: Checkout Flow\nstatus: draft\n---\n\n# Checkout';
    const updated = writePublishFrontmatter(md, { status: 'published' });
    expect(updated).toContain('title: Checkout Flow');
    expect(updated).toContain('status: published');
    expect(updated).not.toContain('status: draft');
  });

  it('treats unknown status values as draft', () => {
    const md = '---\nstatus: garbage\n---\n\n# Doc';
    expect(readPublishFrontmatter(md).status).toBe('draft');
  });
});
