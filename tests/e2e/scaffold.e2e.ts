import { test } from '@playwright/test';

test('desktop scaffold is defined', async () => {
  test.info().annotations.push({ type: 'scope', description: 'scaffold-only e2e placeholder' });
});
