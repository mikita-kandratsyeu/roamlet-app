import type { Page } from '@playwright/test';

const settingsName = /^(Settings|Настройки)$/;

export async function openSettings(page: Page) {
  await page.getByRole('button', { name: /^(Menu|Меню)$/ }).click();
  await page.getByRole('menuitem', { name: settingsName }).click();
  return page.getByRole('dialog', { name: settingsName });
}

export async function closeSettings(page: Page) {
  await page
    .getByRole('dialog', { name: settingsName })
    .getByRole('button', { name: /^(Close dialog|Закрыть диалог)$/ })
    .click();
}

export async function chooseSetting(
  page: Page,
  name: string | RegExp,
  role: 'radio' | 'button' = 'radio',
) {
  const settings = await openSettings(page);
  await settings.getByRole(role, { name, exact: true }).click();
  await closeSettings(page);
}
