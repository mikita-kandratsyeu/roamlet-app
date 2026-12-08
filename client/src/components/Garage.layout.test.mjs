import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const css = await Promise.all(
  ['./Garage.css', './Library.css'].map((path) => readFile(new URL(path, import.meta.url), 'utf8')),
);

test('garage description uses available width and fits narrow screens', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.setContent(`<style>
        ${css.join('\n')}
        body { margin: 0; }
        .garage-library { width: min(1200px, calc(100vw - 32px)); margin-inline: auto; }
      </style><div class="route-library garage-library">
        <p class="library-screen-description garage-screen-description">
          Store bikes on this device with personal flat-ground speed and maintenance notes. Choosing a bike in the planner fills in cycling speed and route profile.
        </p>
      </div>`);

      const metrics = await page.locator('.garage-screen-description').evaluate((description) => ({
        width: description.getBoundingClientRect().width,
        maxWidth: getComputedStyle(description).maxWidth,
        containerWidth: description.parentElement.getBoundingClientRect().width,
        overflow: description.scrollWidth > description.clientWidth,
      }));
      assert.equal(metrics.maxWidth, 'none', `${width}px`);
      assert.equal(metrics.width, metrics.containerWidth, `${width}px`);
      assert.equal(metrics.overflow, false, `${width}px`);
      if (width > 672) assert.ok(metrics.width > 672, `${width}px`);
    }
  } finally {
    await browser.close();
  }
});

test('maintenance dropdown aligns its value left and chevron right', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await page.setContent(`<style>
      ${css.join('\n')}
      .planner-choice { display: flex; justify-content: center; align-items: center; gap: 8px; box-sizing: border-box; }
      .planner-choice-value { display: inline-flex; align-items: center; }
    </style><div class="garage-dialog-content">
      <div class="garage-maintenance-grid" style="width: 320px">
        <button class="planner-choice">
          <span class="planner-choice-value"><span>General service</span></span>
          <svg width="14" height="14" aria-hidden="true"></svg>
        </button>
      </div>
    </div>`);

    const metrics = await page.locator('.planner-choice').evaluate((button) => {
      const bounds = button.getBoundingClientRect();
      const value = button.querySelector('.planner-choice-value').getBoundingClientRect();
      const chevron = button.querySelector('svg').getBoundingClientRect();
      const style = getComputedStyle(button);
      return {
        justifyContent: style.justifyContent,
        valueLeft: value.left - bounds.left,
        chevronRight: bounds.right - chevron.right,
        borderLeft: parseFloat(style.borderLeftWidth),
        borderRight: parseFloat(style.borderRightWidth),
        paddingLeft: parseFloat(style.paddingLeft),
        paddingRight: parseFloat(style.paddingRight),
      };
    });
    assert.equal(metrics.justifyContent, 'space-between');
    assert.equal(metrics.valueLeft, metrics.borderLeft + metrics.paddingLeft);
    assert.equal(metrics.chevronRight, metrics.borderRight + metrics.paddingRight);
  } finally {
    await browser.close();
  }
});
