import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const css = await readFile(new URL('./OnboardingDialog.css', import.meta.url), 'utf8');

test('onboarding distinguishes a disabled action from draft loading', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<style>${css}</style>
      <div class="onboarding-actions">
        <button class="onboarding-primary" aria-disabled="true">Continue</button>
        <button class="onboarding-primary" aria-disabled="true" aria-busy="true">Checking draft</button>
      </div>`);
    const cursors = await page
      .locator('button')
      .evaluateAll((buttons) => buttons.map((button) => getComputedStyle(button).cursor));
    assert.deepEqual(cursors, ['not-allowed', 'progress']);
  } finally {
    await browser.close();
  }
});
