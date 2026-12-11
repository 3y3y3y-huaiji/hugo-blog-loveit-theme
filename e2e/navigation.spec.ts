import { test, expect } from '@playwright/test';

import { trackPageErrors } from './helpers.js';

test('首页与桌面导航可用', async ({ page }) => {
    const assertNoErrors = trackPageErrors(page);

    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page.locator('nav.hextra-max-navbar-width')).toContainText('安卓人的博客');
    await expect(page.locator('main#content h1').first()).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/posts/"]').click();
    await expect(page).toHaveURL(/\/posts\/$/);
    await expect(page.locator('main#content')).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/tags/"]').click();
    await expect(page).toHaveURL(/\/tags\/$/);
    await expect(page.locator('main#content')).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/categories/"]').click();
    await expect(page).toHaveURL(/\/categories\/$/);
    await expect(page.locator('main#content')).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/about/"]').click();
    await expect(page).toHaveURL(/\/about\/$/);
    await expect(page.getByRole('heading', { name: '关于', exact: true })).toBeVisible();

    assertNoErrors();
});
