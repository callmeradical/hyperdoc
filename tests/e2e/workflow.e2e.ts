import { test, expect } from '@playwright/test';

test.describe('Hyperdoc workflow', () => {
  test.beforeEach(async ({ page }) => {
    // Clear mock state so each test starts fresh
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.removeItem('hyperdoc.mock.git.v1');
      localStorage.removeItem('hyperdoc.repo-registry.v1');
      localStorage.removeItem('hyperdoc.document-status.v1');
      localStorage.removeItem('hyperdoc.publish-config.v1');
      localStorage.removeItem('hyperdoc.publish-status.v1');
    });
    await page.goto('/');
    await page.waitForSelector('.doc-sidebar');
  });

  test('boots into workspace with empty sidebar', async ({ page }) => {
    await expect(page.locator('.sidebar-header-label')).toHaveText('Hyperdoc');
    await expect(page.locator('.doc-sidebar-empty')).toBeVisible();
    await expect(page.locator('.doc-sidebar-empty')).toContainText('No projects yet');
  });

  test('create a project via + Project button', async ({ page }) => {
    await page.click('text=+ Project');
    await expect(page.locator('h2')).toContainText('New project');

    await page.fill('#new-folder-name', 'Mobile App');
    await page.click('.dialog-actions .wlc-btn-primary');

    // Should navigate to the starter doc and show the project
    await page.waitForSelector('.project-header');
    await expect(page.locator('.project-name')).toHaveText('Mobile App');
  });

  test('create a document inside a project', async ({ page }) => {
    // First create a project
    await page.click('text=+ Project');
    await page.fill('#new-folder-name', 'API Platform');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.project-header');

    // Project should auto-expand after navigating to starter doc
    await expect(page.locator('.project-add-doc')).toBeVisible({ timeout: 5000 });

    // Click "+ New document" inside the project
    await page.click('.project-add-doc');
    await expect(page.locator('.dialog-overlay h2')).toContainText('New document in Api Platform');

    await page.fill('#new-doc-name', 'rate-limiting');
    await page.click('.dialog-actions .wlc-btn-primary');

    // Should open the new doc in the editor
    await page.waitForSelector('.hyperdoc-editor-content');
    await expect(page.locator('.doc-list-item-active')).toContainText('rate-limiting');
  });

  test('create a document via + button (uncategorized)', async ({ page }) => {
    await page.click('.sidebar-header-btn[title="New document"]');
    await expect(page.locator('h2')).toContainText('New document');

    await page.fill('#new-doc-name', 'meeting-notes');
    await page.click('.dialog-actions .wlc-btn-primary');

    await page.waitForSelector('.hyperdoc-editor-content');
    await expect(page.locator('.uncategorized-header')).toHaveText('Documents');
    await expect(page.locator('.doc-list-item-active')).toContainText('meeting-notes');
  });

  test('toggle sidebar visibility', async ({ page }) => {
    await expect(page.locator('.doc-sidebar')).toBeVisible();

    await page.click('.sidebar-toggle-btn');
    await expect(page.locator('.doc-sidebar')).not.toBeVisible();

    await page.click('.sidebar-toggle-btn');
    await expect(page.locator('.doc-sidebar')).toBeVisible();
  });

  test('open and close publish drawer', async ({ page }) => {
    // Create a doc first so we have something to publish
    await page.click('.sidebar-header-btn[title="New document"]');
    await page.fill('#new-doc-name', 'draft-doc');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.hyperdoc-editor-content');

    // Open publish drawer
    await page.click('.drawer-toggle');
    await expect(page.locator('.publish-drawer')).toBeVisible();
    await expect(page.locator('.drawer-title')).toHaveText('Publish');

    // Should show status buttons
    await expect(page.locator('.drawer-status-btn')).toHaveCount(3);
    await expect(page.locator('.drawer-status-btn-active')).toContainText('Draft');

    // Close drawer
    await page.click('.publish-drawer .wlc-btn-ghost');
    await expect(page.locator('.publish-drawer')).not.toBeVisible();
  });

  test('change document status via drawer', async ({ page }) => {
    // Create a doc
    await page.click('.sidebar-header-btn[title="New document"]');
    await page.fill('#new-doc-name', 'status-test');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.hyperdoc-editor-content');

    // Open drawer and change status to In Review
    await page.click('.drawer-toggle');
    await page.waitForSelector('.drawer-status-btn');

    await page.click('text=In Review');
    await expect(page.locator('.drawer-status-btn-active')).toContainText('In Review');

    // The sidebar status dot should reflect the yellow color
    const dot = page.locator('.doc-list-item-active .status-dot');
    await expect(dot).toBeVisible();
  });

  test('configure publish target', async ({ page }) => {
    await page.click('.drawer-toggle');
    await expect(page.locator('.publish-drawer')).toBeVisible();

    // Set a target repo
    await page.fill('.publish-drawer .wlc-input', '/tmp/test-publish-target');
    await page.click('.publish-drawer .wlc-btn-ghost:has-text("Save")');

    // Should show success
    await expect(page.locator('.drawer-value')).toContainText('/tmp/test-publish-target');
  });

  test('full publish flow: create project, doc, set status, publish', async ({ page }) => {
    // 1. Create project
    await page.click('text=+ Project');
    await page.fill('#new-folder-name', 'Payments');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.project-header');

    // 2. Project auto-expands after starter doc creation
    await page.waitForSelector('.project-add-doc');
    await page.click('.project-add-doc');
    await page.fill('#new-doc-name', 'checkout-flow');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.hyperdoc-editor-content');

    // 3. Open drawer, verify draft status
    await page.click('.drawer-toggle');
    await expect(page.locator('.drawer-status-btn-active')).toContainText('Draft');

    // 4. Advance to In Review
    await page.click('text=In Review');
    await expect(page.locator('.drawer-status-btn-active')).toContainText('In Review');

    // 5. Configure publish target
    await page.fill('.publish-drawer .wlc-input >> nth=0', '/tmp/payments-repo');
    await page.click('.publish-drawer .wlc-btn-ghost:has-text("Save")');
    await page.waitForSelector('.drawer-value');

    // 6. Manually advance status to Published
    await page.click('.drawer-status-btn:has-text("Published")');
    await expect(page.locator('.drawer-status-btn-active')).toContainText('Published');
  });

  test('keyboard shortcut Cmd+N opens new document dialog', async ({ page }) => {
    await page.keyboard.press('Meta+n');
    await expect(page.locator('.dialog-overlay')).toBeVisible();
    await expect(page.locator('h2')).toContainText('New document');

    // Cancel
    await page.click('text=Cancel');
    await expect(page.locator('.dialog-overlay')).not.toBeVisible();
  });

  test('delete a document via ... menu', async ({ page }) => {
    // Create a doc to delete
    await page.click('.sidebar-header-btn[title="New document"]');
    await page.fill('#new-doc-name', 'to-delete');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.hyperdoc-editor-content');
    await expect(page.locator('.doc-list-item-active')).toContainText('to-delete');

    // Hover over the doc item to reveal the ... button
    await page.hover('.doc-list-item-wrap');
    await expect(page.locator('.doc-item-more')).toBeVisible();

    // Click the ... button
    await page.click('.doc-item-more');
    await expect(page.locator('.ctx-menu')).toBeVisible();

    // Click Delete (no confirmation dialog — deletes immediately)
    await page.click('.ctx-menu-danger');

    // Doc should be gone from sidebar
    await expect(page.locator('.doc-list-item')).toHaveCount(0);
  });

  test('rename a document via ... menu', async ({ page }) => {
    // Create a doc
    await page.click('.sidebar-header-btn[title="New document"]');
    await page.fill('#new-doc-name', 'original-name');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.hyperdoc-editor-content');

    // Open ... menu and click Rename
    await page.hover('.doc-list-item-wrap');
    await page.click('.doc-item-more');
    await page.click('.ctx-menu-item:has-text("Rename")');

    // Rename dialog should appear
    await expect(page.locator('.dialog-overlay')).toBeVisible();
    await page.fill('#rename-doc', 'renamed-doc');
    await page.click('.dialog-actions .wlc-btn-primary');

    // Should navigate to renamed doc
    await page.waitForSelector('.doc-list-item-active');
    await expect(page.locator('.doc-list-item-active')).toContainText('renamed-doc');
  });

  test('duplicate a document via ... menu', async ({ page }) => {
    // Create a doc
    await page.click('.sidebar-header-btn[title="New document"]');
    await page.fill('#new-doc-name', 'my-doc');
    await page.click('.dialog-actions .wlc-btn-primary');
    await page.waitForSelector('.hyperdoc-editor-content');

    // Open ... menu and click Duplicate
    await page.hover('.doc-list-item-wrap');
    await page.click('.doc-item-more');
    await page.click('.ctx-menu-item:has-text("Duplicate")');

    // Should have 2 docs now
    await expect(page.locator('.doc-list-item')).toHaveCount(2);
    await expect(page.locator('.doc-list-item-active')).toContainText('my-doc-copy');
  });

  test('keyboard shortcut Cmd+Shift+N opens new project dialog', async ({ page }) => {
    await page.keyboard.press('Meta+Shift+n');
    await expect(page.locator('.dialog-overlay')).toBeVisible();
    await expect(page.locator('h2')).toContainText('New project');

    await page.click('text=Cancel');
  });
});
