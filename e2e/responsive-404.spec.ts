import { test, expect } from '@playwright/test';

import { trackPageErrors } from './helpers.js';

test.use({ viewport: { width: 390, height: 844 } });

test('移动端菜单可以展开并导航且无横向溢出', async ({ page }) => {
    const assertNoErrors = trackPageErrors(page);

    await page.goto('/');
    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(hasOverflow).toBe(false);

    const menuBtn = page.locator('button.hextra-hamburger-menu');
    await menuBtn.click();
    await expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
    await page.locator('.hextra-sidebar-container a[href="/posts/"]').first().click();
    await expect(page).toHaveURL(/\/posts\/$/);

    assertNoErrors();
});

test('不存在的路径返回 404 页面', async ({ page }) => {
    const assertNoErrors = trackPageErrors(page, { allow404: true });

    const response = await page.goto('/this-page-does-not-exist/');
    expect(response?.status()).toBe(404);
    await expect(page.locator('body')).toContainText('页面不存在');

    assertNoErrors();
});
