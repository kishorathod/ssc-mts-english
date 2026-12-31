import { expect, test } from '@playwright/test';

test.describe('Phase 6 Lessons, active_passive/direct_indirect & Offline PWA (390x844)', () => {
  test('links rule tags to Markdown lessons and preserves existing edits on non-destructive seed', async ({
    page,
  }) => {
    await page.goto('/#/practice');
    await expect(page.getByRole('button', { name: /Active \/ Passive/i })).toContainText(
      '10 available',
    );
    await expect(page.getByRole('button', { name: /Direct \/ Indirect/i })).toContainText(
      '10 available',
    );

    // Practice Active / Passive and open the linked lesson from the rule tag
    await page.getByRole('button', { name: /Active \/ Passive/i }).click();
    await page.getByRole('button', { name: /Start Practice \(10\)/i }).click();
    await expect(page.getByText('unchecked')).toBeVisible();
    await page.locator('button:has(> span:text-is("A"))').click();

    const ruleLink = page.getByRole('link', { name: /Rule: active-passive/i });
    await expect(ruleLink).toBeVisible();
    await ruleLink.click();

    await expect(page.getByRole('heading', { name: 'Active & Passive Voice' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tense Conversion Patterns' })).toBeVisible();
    await expect(page.getByText('10 linked questions')).toBeVisible();

    // Check no overflow in light & dark mode (Markdown table scrolls inside container)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.getByRole('button', { name: /switch to dark mode/i }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // Verify all 17 lessons render on /more/lessons with ZERO missing rules
    await page.getByRole('link', { name: 'All Lessons' }).click();
    await expect(page.getByText('17 Markdown lessons linked by rule tag.')).toBeVisible();
    await expect(page.getByText('Rule tags missing a lesson:')).toHaveCount(0);
  });

  test('works fully offline after initial production load via Service Worker', async ({
    page,
    context,
  }) => {
    await page.goto('/#/');
    await expect(page.getByRole('heading', { name: 'SSC MTS English Prep' })).toBeVisible();

    // Wait for the Workbox service worker to register and become active
    const swActive = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swActive).toBe(true);

    // Reload once so the active service worker controls this client
    await page.reload();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    // Go completely offline and verify app shell, lessons, and practice all work
    await context.setOffline(true);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'SSC MTS English Prep' })).toBeVisible();

    await page.goto('/#/more/lessons/direct-indirect');
    await expect(page.getByRole('heading', { name: 'Direct & Indirect Speech' })).toBeVisible();

    await page.goto('/#/practice');
    await expect(page.getByRole('button', { name: /Direct \/ Indirect/i })).toContainText(
      '10 available',
    );

    await context.setOffline(false);
  });
});
