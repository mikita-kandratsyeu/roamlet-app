import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const css = (
  await Promise.all(
    ['../styles.css', './AiRouteChat.css'].map((path) =>
      readFile(new URL(path, import.meta.url), 'utf8'),
    ),
  )
)
  .join('\n')
  .replaceAll(/@import[^;]+;/g, '');

test('assistant Markdown starts at the bubble padding despite its screen-reader label', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<style>${css}</style>
      <div class="route-chat-reply">
        <div class="route-chat-answer">
          <span class="sr-only">AI assistant:</span>
          <p>Reply text.</p>
        </div>
      </div>`);

    const offset = await page.locator('.route-chat-answer p').evaluate((paragraph) => {
      const bubble = paragraph.parentElement;
      if (!bubble) throw new Error('Markdown paragraph must be inside a chat bubble');
      return paragraph.getBoundingClientRect().top - bubble.getBoundingClientRect().top;
    });

    assert.equal(offset, 10);
  } finally {
    await browser.close();
  }
});
