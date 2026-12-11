import { test, expect } from '@playwright/test';

import { trackPageErrors } from './helpers.js';

test('搜索能返回结果并跳转到文章页', async ({ page }) => {
    const assertNoErrors = trackPageErrors(page);

    await page.goto('/');
    const searchTrigger = page.locator('nav.hextra-max-navbar-width button.hextra-search-trigger').first();
    await searchTrigger.click();
    const searchInput = page.locator('input.hextra-search-input').first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('周记');
    const firstResult = page.locator('#hextra-search-results a').first();
    await expect(firstResult).toBeVisible({ timeout: 10_000 });
    await firstResult.click();
    await expect(page.locator('main#content')).toBeVisible();

    assertNoErrors();
});

test('暗色模式切换生效并在刷新后保持', async ({ page }) => {
    const assertNoErrors = trackPageErrors(page);

    await page.goto('/');
    const toggle = page.locator('footer button.hextra-theme-toggle').first();
    await toggle.click();
    await page.locator('footer .hextra-theme-toggle-options [data-item="dark"]').first().click();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);

    await page.reload();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);

    assertNoErrors();
});
