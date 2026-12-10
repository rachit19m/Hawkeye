import { test, expect } from '@playwright/test';

test('workspace navigation and overview motion', async ({ page }) => {
  await expect(async () => { await page.goto('http://127.0.0.1:5173'); }).toPass({ timeout: 30000 });
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(nav.getByRole('button')).toHaveCount(7);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.motion-canvas')).toBeVisible();
  const canvas = page.locator('.motion-canvas');
  const bounds = await canvas.boundingBox();
  expect(bounds?.width).toBeGreaterThan(0);
  await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
  await page.screenshot({ path: 'test-results/desktop.png', fullPage: true });
  for (const name of ['Video Analysis','Tracking & Trajectory','Payload Assessment','Event Logs','Dataset & Model','Settings','Overview']) {
    await nav.getByRole('button', { name, exact: false }).click();
    await expect(nav.getByRole('button', { name, exact: false })).toHaveAttribute('aria-current','page');
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.page-transition')).toHaveCSS('animation-name','none');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(nav).toBeVisible();
  await page.screenshot({ path: 'test-results/mobile.png', fullPage: true });
});
