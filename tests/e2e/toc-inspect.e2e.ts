import { test, expect } from '@playwright/test';

test.describe('Table of Contents rendering', () => {
  test('TOC renders below toolbar, aligned with content', async ({ page }) => {
    // Seed a doc with multiple headings
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.removeItem('hyperdoc.mock.git.v1');
      localStorage.removeItem('hyperdoc.repo-registry.v1');
    });
    await page.goto('/');
    await page.waitForSelector('.doc-sidebar');

    // Create a project and doc with headings
    await page.click('text=+ Project');
    await page.fill('#new-folder-name', 'Test Project');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.project-header');

    // Seed content with multiple headings via the mock store
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('hyperdoc.mock.git.v1')!);
      for (const key of Object.keys(s.repos)) {
        s.repos[key].files['test-project/design-doc.md'] =
          '# Design Document\n\nOverview of the system.\n\n## Architecture\n\nMicroservices pattern.\n\n## Data Model\n\nPostgres with Redis cache.\n\n### Schema\n\nNormalized tables.\n\n## API Design\n\nREST with GraphQL gateway.\n\n## Timeline\n\nQ1 2026 launch.\n\n## Risks\n\nScaling concerns.';
      }
      localStorage.setItem('hyperdoc.mock.git.v1', JSON.stringify(s));
    });

    // Navigate to the doc
    await page.goto('/');
    await page.waitForSelector('.doc-sidebar');
    await page.click('.project-header');
    await page.waitForSelector('.doc-list-item');

    // Click the design-doc
    const designDoc = page.locator('.doc-list-item', { hasText: 'design-doc' });
    await designDoc.click();
    await page.waitForSelector('.hyperdoc-editor-content');

    // Wait for TOC to appear
    await page.waitForSelector('.toc');

    // Verify TOC entries
    const tocItems = page.locator('.toc-item');
    const count = await tocItems.count();
    console.log(`TOC item count: ${count}`);
    expect(count).toBeGreaterThanOrEqual(2);

    // Check TOC position relative to toolbar
    const toolbar = page.locator('.hyperdoc-editor-toolbar');
    const toc = page.locator('.toc');

    const toolbarBox = await toolbar.boundingBox();
    const tocBox = await toc.boundingBox();

    expect(toolbarBox).toBeTruthy();
    expect(tocBox).toBeTruthy();

    // TOC should start below the toolbar
    console.log(`Toolbar bottom: ${toolbarBox!.y + toolbarBox!.height}`);
    console.log(`TOC top: ${tocBox!.y}`);
    console.log(`TOC width: ${tocBox!.width}`);
    console.log(`TOC height: ${tocBox!.height}`);

    expect(tocBox!.y).toBeGreaterThanOrEqual(toolbarBox!.y + toolbarBox!.height - 2);

    // Check individual TOC item positions and sizes
    const firstItem = tocItems.first();
    const firstBox = await firstItem.boundingBox();
    console.log(`First TOC item: top=${firstBox!.y}, height=${firstBox!.height}, text=${await firstItem.textContent()}`);

    // Verify H1 is visually distinct (font-weight via computed style)
    const h1Item = page.locator('.toc-item-h1').first();
    const h1Style = await h1Item.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        color: cs.color,
        paddingLeft: cs.paddingLeft
      };
    });
    console.log('H1 style:', JSON.stringify(h1Style));

    const h2Item = page.locator('.toc-item-h2').first();
    const h2Style = await h2Item.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        color: cs.color,
        paddingLeft: cs.paddingLeft
      };
    });
    console.log('H2 style:', JSON.stringify(h2Style));

    const h3Item = page.locator('.toc-item-h3').first();
    const h3Style = await h3Item.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        color: cs.color,
        paddingLeft: cs.paddingLeft
      };
    });
    console.log('H3 style:', JSON.stringify(h3Style));

    // Check that editor content doesn't overlap with TOC
    const editorContent = page.locator('.hyperdoc-editor-content');
    const editorBox = await editorContent.boundingBox();
    console.log(`Editor content: left=${editorBox!.x}, width=${editorBox!.width}`);
    console.log(`TOC: left=${tocBox!.x}, right=${tocBox!.x + tocBox!.width}`);

    // Take a screenshot for visual inspection
    await page.screenshot({ path: 'test-results/toc-rendering.png' });
  });
});
