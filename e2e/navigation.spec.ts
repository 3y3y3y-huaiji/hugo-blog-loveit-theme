import { test, expect } from '@playwright/test';

import { trackPageErrors } from './helpers.js';

test('首页与桌面导航可用', async ({ page }) => {
    const assertNoErrors = trackPageErrors(page);

    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page.locator('nav.hextra-max-navbar-width')).toContainText('安卓人的技术周记');
    await expect(page.locator('[data-home-post] h3 a').first()).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/posts/"]').click();
    await expect(page).toHaveURL(/\/posts\/$/);
    await expect(page.locator('main#content h3 a').first()).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/tags/"]').click();
    await expect(page).toHaveURL(/\/tags\/$/);
    await expect(page.locator('main#content a[href^="/tags/"]').first()).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/categories/"]').click();
    await expect(page).toHaveURL(/\/categories\/$/);
    await expect(page.locator('main#content a[href^="/categories/"]').first()).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/archive/"]').click();
    await expect(page).toHaveURL(/\/archive\/$/);
    await expect(page.getByRole('heading', { name: '历史文章归档' })).toBeVisible();

    await page.locator('nav.hextra-max-navbar-width a[href="/about/"]').click();
    await expect(page).toHaveURL(/\/about\/$/);
    await expect(page.getByRole('heading', { name: '关于', exact: true })).toBeVisible();

    assertNoErrors();
});
