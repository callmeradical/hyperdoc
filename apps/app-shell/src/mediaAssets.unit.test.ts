import { describe, expect, it } from 'vitest';
import { planImageAsset, SUPPORTED_IMAGE_TYPES_DESCRIPTION } from './mediaAssets';

describe('media asset planning', () => {
  it('creates deterministic repository and markdown asset paths for supported images', () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

    const firstPlan = planImageAsset({
      documentPath: 'docs/spec.md',
      fileName: 'diagram.png',
      mimeType: 'image/png',
      bytes
    });

    const secondPlan = planImageAsset({
      documentPath: 'docs/spec.md',
      fileName: 'diagram.png',
      mimeType: 'image/png',
      bytes
    });

    expect(firstPlan.status).toBe('accepted');
    expect(secondPlan.status).toBe('accepted');

    if (firstPlan.status !== 'accepted' || secondPlan.status !== 'accepted') {
      throw new Error('Expected accepted plans.');
    }

    expect(firstPlan.repoAssetPath).toEqual(secondPlan.repoAssetPath);
    expect(firstPlan.repoAssetPath).toMatch(/^docs\/\.rorschach-assets\/spec\/diagram-[a-f0-9]{8}\.png$/);
    expect(firstPlan.markdownPath).toMatch(/^\.rorschach-assets\/spec\/diagram-[a-f0-9]{8}\.png$/);
    expect(firstPlan.altText).toBe('diagram');
  });

  it('resolves extension from mime type when clipboard filename has no extension', () => {
    const plan = planImageAsset({
      documentPath: 'README.md',
      fileName: 'clipboard-item',
      mimeType: 'image/webp',
      bytes: new Uint8Array([1, 2, 3, 4])
    });

    expect(plan.status).toBe('accepted');
    if (plan.status !== 'accepted') {
      throw new Error('Expected accepted plan.');
    }

    expect(plan.repoAssetPath).toMatch(/^\.rorschach-assets\/readme\/clipboard-item-[a-f0-9]{8}\.webp$/);
    expect(plan.markdownPath).toMatch(/^\.rorschach-assets\/readme\/clipboard-item-[a-f0-9]{8}\.webp$/);
  });

  it('accepted plan produces valid MarkdownImageFileInsertResult shape', () => {
    const plan = planImageAsset({
      documentPath: 'notes/todo.md',
      fileName: 'screenshot.png',
      mimeType: 'image/png',
      bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5])
    });

    expect(plan.status).toBe('accepted');
    if (plan.status !== 'accepted') throw new Error('Expected accepted');

    // Verify contract matches MarkdownImageFileInsertResult.inserted
    expect(typeof plan.markdownPath).toBe('string');
    expect(plan.markdownPath.length).toBeGreaterThan(0);
    expect(typeof plan.altText).toBe('string');
    expect(plan.markdownPath).toContain('.png');
  });

  it('handles nested document paths with correct relative markdown paths', () => {
    const plan = planImageAsset({
      documentPath: 'projects/alpha/design.md',
      fileName: 'mockup.jpg',
      mimeType: 'image/jpeg',
      bytes: new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 1, 2])
    });

    expect(plan.status).toBe('accepted');
    if (plan.status !== 'accepted') throw new Error('Expected accepted');

    // Asset should be relative to document directory
    expect(plan.repoAssetPath).toMatch(/^projects\/alpha\/\.rorschach-assets\//);
    expect(plan.markdownPath).toMatch(/^\.rorschach-assets\//);
    // Markdown path should NOT start with projects/alpha (it's relative)
    expect(plan.markdownPath).not.toContain('projects/');
  });

  it('rejects empty byte arrays', () => {
    const plan = planImageAsset({
      documentPath: 'doc.md',
      fileName: 'empty.png',
      mimeType: 'image/png',
      bytes: new Uint8Array([])
    });

    expect(plan.status).toBe('rejected');
  });

  it('rejects unsupported binaries with a clear validation message', () => {
    const plan = planImageAsset({
      documentPath: 'docs/spec.md',
      fileName: 'setup.exe',
      mimeType: 'application/x-msdownload',
      bytes: new Uint8Array([77, 90, 144])
    });

    expect(plan.status).toBe('rejected');
    if (plan.status !== 'rejected') {
      throw new Error('Expected rejected plan.');
    }

    expect(plan.message).toContain('setup.exe');
    expect(plan.message).toContain(SUPPORTED_IMAGE_TYPES_DESCRIPTION);
  });
});
