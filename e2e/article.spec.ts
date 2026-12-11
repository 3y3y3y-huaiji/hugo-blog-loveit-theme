import { test, expect } from '@playwright/test';

import { trackPageErrors } from './helpers.js';

test('文章页或关于页渲染、SEO 元数据与图片资源正常', async ({ page }) => {
    const assertNoErrors = trackPageErrors(page);

    await page.goto('/posts/');
    await expect(page.locator('link[rel="alternate"][type="application/rss+xml"]')).toHaveCount(1);
    const postLinks = page.locator('main#content h3 a');
    if ((await postLinks.count()) > 0) {
        await postLinks.first().click();
        await expect(page).toHaveURL(/\/\d{4}\/\d{2}\/\d{2}\/.+\/$/);
    } else {
        await page.goto('/about/');
        await expect(page).toHaveURL(/\/about\/$/);
    }

    await expect(page.locator('main#content h1').first()).toBeVisible();
    await expect(page.locator('main#content .content').first()).toBeVisible();

    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical).toBeTruthy();

    const description = await page
        .locator('meta[name="Description"], meta[name="description"]')
        .first()
        .getAttribute('content');
    expect(description && description.trim().length).toBeGreaterThan(0);

    const brokenImages = await page.evaluate(() =>
        Array.from(document.querySelectorAll('img'))
            .filter((img) => img.complete && img.naturalWidth === 0)
            .map((img) => img.src),
    );
    expect(brokenImages).toEqual([]);

    assertNoErrors();
});
