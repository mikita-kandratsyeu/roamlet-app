import { chooseSetting } from './headerSettings';
import { test, expect, type Locator } from '@playwright/test';

const key = 'roamlet:disclaimer:v2';
const tourKey = 'roamlet:onboarding:v1';
const warning =
  'Your acknowledgement could not be saved. You can keep planning now, but this notice will appear again next time.';

test.use({ storageState: { cookies: [], origins: [] } });

async function acceptDocuments(dialog: Locator) {
  for (const checkbox of await dialog.getByRole('checkbox').all()) await checkbox.check();
  await dialog.getByRole('button', { name: /^(Continue to Roamlet|Продолжить)$/ }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route('**/__fixtures__/map-style.json', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#e8efe7' } },
        ],
      },
    }),
  );
  await page.route('https://api.heigit.org/**', (route) => route.abort());
});

for (const language of ['en', 'ru']) {
  for (const theme of ['light', 'dark']) {
    test(`${language} ${theme}: mandatory, accessible and remembered`, async ({
      page,
    }, testInfo) => {
      await page.addInitScript(
        ({ language, theme }) => {
          localStorage.setItem('roamlet-language', language);
          localStorage.setItem('roamlet-theme', theme);
        },
        { language, theme },
      );
      await page.goto('/');
      const title = language === 'en' ? 'Before you plan' : 'Перед планированием';
      const label = language === 'en' ? 'Continue to Roamlet' : 'Продолжить';
      const dialog = page.getByRole('dialog', { name: title });
      const confirm = dialog.getByRole('button', { name: label });
      const terms = dialog.locator('a[href^="/legal/terms.html"]');
      const privacy = dialog.locator('a[href^="/legal/privacy.html"]');
      const [acceptTerms, readPrivacy] = await dialog.getByRole('checkbox').all();
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('note')).toBeVisible();
      await expect(confirm).toBeFocused();
      await expect(confirm).toBeDisabled();
      await expect(dialog.getByRole('button')).toHaveCount(1);
      const viewport = page.viewportSize()!;
      if (testInfo.project.name === 'desktop') {
        const [art, safetyHeading, notice] = await Promise.all([
          dialog.locator('.onboarding-art').boundingBox(),
          dialog.getByRole('heading', { name: 'Plan with care' }).boundingBox(),
          dialog.getByRole('note').boundingBox(),
        ]);
        expect(art).not.toBeNull();
        expect(safetyHeading).not.toBeNull();
        expect(notice).not.toBeNull();
        expect(art!.y - safetyHeading!.y).toBeLessThanOrEqual(110);
        expect(notice!.y).toBeGreaterThan(safetyHeading!.y + safetyHeading!.height);
        for (const link of await dialog.locator('.onboarding-legal-links a').all()) {
          const bounds = await link.boundingBox();
          expect(bounds!.height).toBeGreaterThanOrEqual(44);
        }
      } else if (viewport.height <= 480) {
        const bodyBounds = await dialog.locator('.dialog-body').boundingBox();
        const footerBounds = await dialog.locator('.dialog-footer').boundingBox();
        const layout = await dialog.evaluate((element) => {
          const consentBounds = Array.from(element.querySelectorAll('.onboarding-consent')).map(
            (consent) => consent.getBoundingClientRect(),
          );
          const checkboxBounds = Array.from(element.querySelectorAll('.onboarding-consent input'))
            .map((input) => input.getBoundingClientRect())
            .map((box, index) =>
              Math.abs(
                box.top +
                  box.height / 2 -
                  (consentBounds[index].top + consentBounds[index].height / 2),
              ),
            );
          const body = element.querySelector('.dialog-body');
          if (!body) throw new Error('Missing onboarding body');
          return {
            checkboxOffsets: checkboxBounds,
          };
        });
        await dialog.locator('.onboarding-consent').last().scrollIntoViewIfNeeded();
        const scrollLayout = await dialog.evaluate((element) => {
          const body = element.querySelector('.dialog-body');
          const footer = element.querySelector('.dialog-footer');
          const consent = element.querySelector('.onboarding-consent:nth-of-type(2)');
          if (!body || !footer || !consent) throw new Error('Missing onboarding scroll region');
          const bodyBounds = body.getBoundingClientRect();
          const consentBounds = consent.getBoundingClientRect();
          const footerBounds = footer.getBoundingClientRect();
          return {
            bodyScrollable: body.scrollHeight > body.clientHeight,
            consentVisible:
              consentBounds.top >= bodyBounds.top && consentBounds.bottom <= bodyBounds.bottom,
            footerVisible: footerBounds.bottom <= window.innerHeight,
          };
        });
        expect(footerBounds!.y).toBeGreaterThan(bodyBounds!.y);
        expect(footerBounds!.y + footerBounds!.height).toBeLessThanOrEqual(viewport.height);
        expect(scrollLayout.bodyScrollable).toBe(true);
        expect(scrollLayout.consentVisible).toBe(true);
        expect(scrollLayout.footerVisible).toBe(true);
        expect(layout.checkboxOffsets.every((offset) => offset <= 1)).toBe(true);
      }
      for (const checkbox of [acceptTerms, readPrivacy]) {
        const layout = await checkbox.evaluate((input) => {
          const label = input.closest('label')!;
          const box = input.getBoundingClientRect();
          const row = label.getBoundingClientRect();
          return {
            checkboxHeight: box.height,
            rowHeight: label.offsetHeight,
            leftAligned: box.left - row.left < 24,
            verticalOffset: Math.abs(box.top + box.height / 2 - (row.top + row.height / 2)),
          };
        });
        expect(layout.checkboxHeight).toBeLessThanOrEqual(24);
        expect(layout.rowHeight).toBeGreaterThanOrEqual(44);
        expect(layout.leftAligned).toBe(true);
        expect(layout.verticalOffset).toBeLessThanOrEqual(1);
      }
      await page.keyboard.press('Escape');
      await page.mouse.click(2, 2);
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(terms).toBeFocused();
      await expect(terms).toHaveAttribute('href', `/legal/terms.html#${language}`);
      await expect(privacy).toHaveAttribute('href', `/legal/privacy.html#${language}`);
      await page.keyboard.press('Shift+Tab');
      await expect(confirm).toBeFocused();
      const bounds = await dialog.boundingBox();
      const buttonBounds = await confirm.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
      expect(buttonBounds!.height).toBeGreaterThanOrEqual(44);
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
      expect(await page.locator('html').evaluate((element) => element.style.colorScheme)).toBe(
        theme,
      );
      await page.screenshot({ path: testInfo.outputPath(`disclaimer-${language}-${theme}.png`) });
      await acceptTerms.check();
      await expect(confirm).toBeDisabled();
      await readPrivacy.check();
      await expect(confirm).toBeEnabled();
      await confirm.click();
      await expect(dialog).toHaveCount(0);
      await page
        .getByRole('button', { name: language === 'en' ? 'Close dialog' : 'Закрыть диалог' })
        .click();
      expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe('acknowledged');
      await page.reload();
      const menuButton = page.getByRole('button', {
        name: language === 'en' ? 'Menu' : 'Меню',
        exact: true,
      });
      await menuButton.click();
      const menu = page.getByRole('menu');
      const help = menu.getByRole('menuitem', {
        name: language === 'en' ? 'Help and data sources' : 'Помощь и источники данных',
      });
      const helpLabel = await help.locator('span').elementHandle();
      for (const path of ['terms', 'privacy']) {
        const item = menu.locator(`a[href="/legal/${path}.html#${language}"]`);
        await expect(item).toHaveAttribute('target', '_blank');
        await expect(item).toBeInViewport({ ratio: 1 });
        const layout = await item.evaluate((element, helpText) => {
          const label = element.querySelector('span')!.getBoundingClientRect();
          const arrow = element.querySelector('svg:last-child')!.getBoundingClientRect();
          return {
            offset: label.left - helpText.getBoundingClientRect().left,
            gap: arrow.left - label.right,
          };
        }, helpLabel);
        expect(layout.offset).toBeCloseTo(0, 0);
        expect(layout.gap).toBeGreaterThan(0);
      }
      await expect(dialog).toHaveCount(0);
      await page.evaluate((key) => localStorage.removeItem(key), key);
      await page.reload();
      await expect(dialog).toBeVisible();
    });
  }
}

test('legacy safety acknowledgement does not open the map before document acceptance', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('roamlet:disclaimer:v1', 'acknowledged'));
  const mapRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/__fixtures__/map-style.json')) mapRequests.push(request.url());
  });
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Before you plan' });
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('link', { name: 'Privacy policy' }).click();
  const document = await popup;
  await expect(document.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
  expect(await document.evaluate(() => window.scrollY)).toBe(0);
  await expect(document.locator('a[href$=".docx"]')).toHaveCount(0);
  await expect(document.locator('main > section[lang="ru"]')).toBeHidden();
  await document.getByRole('link', { name: 'Русский' }).click();
  await expect(
    document.getByRole('heading', { name: 'Политика конфиденциальности' }),
  ).toBeVisible();
  expect(await document.evaluate(() => window.scrollY)).toBe(0);
  await expect(document.locator('main > section[lang="en"]')).toBeHidden();
  await document.setViewportSize({ width: 320, height: 580 });
  expect(await document.locator('html').evaluate((html) => html.scrollWidth)).toBe(320);
  // Activate the language link without Playwright scrolling it into view first.
  const scrollBeforeSwitch = await document.evaluate(() => {
    window.scrollTo(0, 180);
    return window.scrollY;
  });
  expect(scrollBeforeSwitch).toBe(180);
  await document
    .getByRole('link', { name: 'English' })
    .evaluate((link: HTMLAnchorElement) => link.click());
  await expect(document.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
  expect(await document.evaluate(() => window.scrollY)).toBe(scrollBeforeSwitch);
  await document.close();
  expect(mapRequests).toEqual([]);
  const mapRequest = page.waitForRequest('**/__fixtures__/map-style.json');
  await acceptDocuments(dialog);
  await mapRequest;
});

test('legal documents keep a readable layout across languages, themes and narrow screens', async ({
  page,
}) => {
  for (const path of ['terms', 'privacy']) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(`/legal/${path}.html#en`);
    const document = page.locator('main > section:visible');
    await expect(document).toHaveCount(1);
    await expect(document.getByRole('heading', { level: 1 })).toBeVisible();
    const englishTitle = path === 'terms' ? 'Terms of use' : 'Privacy policy';
    await expect(document.getByRole('heading', { name: englishTitle })).toBeVisible();
    await expect(page).toHaveTitle(englishTitle);
    await expect(document.locator('.document-heading')).toBeVisible();
    await expect(document.locator('h2').first()).toBeVisible();
    await expect(page.locator('link[href="legal.css"]')).toHaveCount(1);

    const lightBackground = await page
      .locator('body')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    await page.emulateMedia({ colorScheme: 'dark' });
    const darkBackground = await page
      .locator('body')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(darkBackground).not.toBe(lightBackground);
    await expect(document).toBeVisible();

    await page.getByRole('link', { name: 'Русский' }).click();
    const russianTitle = path === 'terms' ? 'Условия использования' : 'Политика конфиденциальности';
    await expect(page.getByRole('heading', { name: russianTitle })).toBeVisible();
    await expect(page).toHaveTitle(path === 'terms' ? 'Terms of use' : 'Privacy policy');
    await page.setViewportSize({ width: 320, height: 580 });
    expect(await page.locator('html').evaluate((element) => element.scrollWidth)).toBe(320);
    const layout = await page.locator('main > section:visible').evaluate((element) => {
      const card = element.getBoundingClientRect();
      const headingElement = element.querySelector('.document-heading');
      if (!headingElement) throw new Error('Missing document heading');
      const heading = headingElement.getBoundingClientRect();
      const title = headingElement.querySelector('h1');
      if (!title) throw new Error('Missing document title');
      return {
        cardLeft: card.left,
        cardRight: card.right,
        headingLeft: heading.left,
        headingRight: heading.right,
        titleFits: title.scrollWidth <= title.clientWidth,
        titleWhiteSpace: getComputedStyle(title).whiteSpace,
        titleLines: title.querySelectorAll('span').length,
      };
    });
    expect(layout.cardLeft).toBeGreaterThanOrEqual(0);
    expect(layout.cardRight).toBeLessThanOrEqual(320);
    expect(layout.headingLeft).toBeGreaterThanOrEqual(layout.cardLeft);
    expect(layout.headingRight).toBeLessThanOrEqual(layout.cardRight);
    expect(layout.titleFits).toBe(true);
    if (path === 'privacy') {
      expect(layout.titleWhiteSpace).toBe('normal');
      expect(layout.titleLines).toBe(2);
    } else {
      expect(layout.titleWhiteSpace).toBe('nowrap');
      expect(layout.titleLines).toBe(0);
    }
  }
});

test('failed storage does not trap the current opening', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('Unavailable');
    };
    Storage.prototype.setItem = () => {
      throw new Error('Unavailable');
    };
  });
  await page.goto('/');
  await acceptDocuments(page.getByRole('dialog', { name: 'Before you plan' }));
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(
    page.getByText('The tour could not be saved as seen. It may appear again next time.'),
  ).toBeVisible();
  await expect(page.getByText(warning)).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Before you plan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Before you plan' })).toBeVisible();
});

test('the disclaimer precedes draft recovery and language switching still works', async ({
  page,
}) => {
  await page.goto('/');
  await acceptDocuments(page.getByRole('dialog', { name: 'Before you plan' }));
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'draft.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1"><trk><trkseg><trkpt lat="47.26" lon="11.4"/><trkpt lat="47.27" lon="11.41"/></trkseg></trk></gpx>',
    ),
  });
  await expect(page.getByText('Original geometry preserved', { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const databases = await indexedDB.databases();
        for (const database of databases) {
          if (!database.name) continue;
          const found = await new Promise<boolean>((resolve, reject) => {
            const request = indexedDB.open(database.name!);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              if (!db.objectStoreNames.contains('drafts')) {
                db.close();
                resolve(false);
                return;
              }
              const read = db.transaction('drafts').objectStore('drafts').get('current');
              read.onsuccess = () => {
                resolve(!!read.result);
                db.close();
              };
              read.onerror = () => {
                reject(read.error);
                db.close();
              };
            };
          });
          if (found) return true;
        }
        return false;
      }),
    )
    .toBe(true);
  await page.evaluate(
    ([disclaimer, onboarding]) => {
      localStorage.removeItem(disclaimer);
      localStorage.removeItem(onboarding);
    },
    [key, tourKey],
  );
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Before you plan' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Restore your draft?' })).toHaveCount(0);
  await acceptDocuments(page.getByRole('dialog', { name: 'Before you plan' }));
  const restore = page.getByRole('button', { name: 'Restore draft' });
  await expect(restore).toBeFocused();
  const tour = page.getByRole('dialog', { name: 'Welcome to Roamlet' });
  await expect(tour).toHaveCount(0);
  await restore.click();
  await tour.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Route actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Export', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await chooseSetting(page, 'Русский');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Перед планированием' })).toHaveCount(0);
});

test('first-run tour teaches the steps, remembers completion and can be replayed', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  const tour = page.getByRole('dialog', { name: 'Welcome to Roamlet' });
  await expect(tour).toHaveCount(0);
  const modal = page.getByRole('dialog', { name: 'Before you plan' });
  await expect(modal).toBeVisible();
  const original = await modal.elementHandle();
  await acceptDocuments(modal);
  await expect(tour).toBeVisible();
  expect(await tour.evaluate((element, original) => element === original, original)).toBe(true);
  const next = tour.getByRole('button', { name: 'Next step' });
  await expect(next).toBeFocused();
  const back = tour.getByRole('button', { name: 'Previous step' });
  await expect(back).toHaveCount(0);
  const skip = tour.getByRole('button', { name: 'Skip tour' });
  if (testInfo.project.name === 'mobile') await expect(skip).toHaveCount(0);
  else await expect(skip).toBeVisible();
  await expect(tour.getByText('Step 1 of 4')).toBeVisible();
  await expect(tour.locator('.onboarding-route')).toHaveCSS('animation-name', 'onboarding-trace');
  await page.screenshot({ path: testInfo.outputPath('onboarding.png'), animations: 'disabled' });
  await page.keyboard.press('Enter');
  await expect(tour.getByRole('heading', { name: 'Choose how to plan' })).toBeVisible();
  await expect(back).toBeVisible();
  await back.click();
  await expect(back).toHaveCount(0);
  await expect(next).toBeFocused();
  await next.click();
  await next.click();
  await expect(tour.getByRole('heading', { name: 'Know what to expect' })).toBeVisible();
  await next.click();
  await expect(tour.getByRole('heading', { name: 'Keep your routes close' })).toBeVisible();
  await tour.getByRole('button', { name: 'Start planning' }).click();
  await expect(tour).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), tourKey)).toBe('seen');
  await page.reload();
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Help and data sources' }).click();
  await page.getByRole('button', { name: 'Show quick tour' }).click();
  await expect(tour.getByText('Step 1 of 4')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tour).toHaveCount(0);
  await expect(menu).toBeFocused();
});

test('Russian dark tour fits a narrow, short viewport and respects reduced motion', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 500, height: 610 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('roamlet-language', 'ru');
    localStorage.setItem('roamlet-theme', 'dark');
  });
  await page.goto('/');
  const disclaimer = page.getByRole('dialog', { name: 'Перед планированием' });
  const notice = disclaimer.getByRole('note').locator('p');
  await expect(notice).toBeInViewport({ ratio: 1 });
  const art = disclaimer.locator('.onboarding-art');
  await expect(art).toBeInViewport({ ratio: 1 });
  const [titleBounds, artBounds, headingBounds] = await Promise.all([
    disclaimer.getByRole('heading', { level: 2 }).boundingBox(),
    art.boundingBox(),
    disclaimer.getByRole('heading', { level: 3 }).boundingBox(),
  ]);
  expect(artBounds!.y - (titleBounds!.y + titleBounds!.height)).toBeGreaterThanOrEqual(16);
  expect(headingBounds!.y - (artBounds!.y + artBounds!.height)).toBeGreaterThanOrEqual(16);

  await page.setViewportSize({ width: 320, height: 450 });
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(notice).toHaveCSS('font-size', '16px');
  const confirm = disclaimer.getByRole('button', { name: 'Продолжить' });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await acceptDocuments(disclaimer);
  const tour = page.getByRole('dialog', { name: 'Добро пожаловать в Roamlet' });
  const next = tour.getByRole('button', { name: 'Далее' });
  await expect(tour.locator('.onboarding-route')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  const labelOffset = await next.getByText('Далее', { exact: true }).evaluate(async (label) => {
    await document.fonts.ready;
    const text = Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE)!;
    const range = document.createRange();
    range.selectNode(text);
    const { top } = range.getBoundingClientRect();
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(label);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `${fontWeight} ${fontSize} ${fontFamily}`;
    const metrics = context.measureText(text.textContent!);
    // The glyphs are not necessarily centered within the font's bounding box.
    const inkCenter =
      top +
      metrics.fontBoundingBoxAscent +
      (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) / 2;
    const button = label.closest('button')!.getBoundingClientRect();
    return inkCenter - (button.top + button.height / 2);
  });
  expect(Math.abs(labelOffset)).toBeLessThanOrEqual(1);
  const actions = tour.locator('.onboarding-step-actions');
  const [actionsBounds, nextBounds] = await Promise.all([
    actions.boundingBox(),
    next.boundingBox(),
  ]);
  expect(nextBounds!.width).toBeLessThan(actionsBounds!.width * 0.65);
  expect(nextBounds!.x + nextBounds!.width).toBeCloseTo(actionsBounds!.x + actionsBounds!.width);
  await next.click();
  await next.click();
  await next.click();
  await expect(tour.getByText('Шаг 4 из 4')).toBeVisible();
  await expect(tour.locator('.onboarding-art')).toBeHidden();
  const content = tour.getByRole('heading', { name: 'Сохраните и возьмите с собой' });
  await expect(content).toBeInViewport({ ratio: 1 });
  const description = tour.getByText('Нажмите «Сохранить маршрут»', { exact: false });
  await expect(description).toBeInViewport({ ratio: 1 });
  await expect(description).toHaveCSS('font-size', '16px');
  const bounds = await tour.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(450);
  expect(await tour.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(tour.getByRole('button', { name: 'Пропустить' })).toHaveCount(0);
  const back = tour.getByRole('button', { name: 'Предыдущий шаг' });
  const start = tour.getByRole('button', { name: 'Начать планирование' });
  const [backBounds, startBounds] = await Promise.all([back.boundingBox(), start.boundingBox()]);
  for (const button of [backBounds, startBounds]) {
    expect(button!.height).toBeGreaterThanOrEqual(44);
    expect(button!.width).toBeGreaterThanOrEqual(44);
  }
  expect(startBounds!.y + startBounds!.height / 2).toBeCloseTo(
    backBounds!.y + backBounds!.height / 2,
    0,
  );
  expect(startBounds!.x).toBeGreaterThanOrEqual(backBounds!.x + backBounds!.width);
  expect(startBounds!.x + startBounds!.width).toBeCloseTo(actionsBounds!.x + actionsBounds!.width);
  await page.screenshot({ path: testInfo.outputPath('onboarding-buttons.png') });
  await tour.getByRole('button', { name: 'Закрыть диалог' }).click();
  await expect(tour).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), tourKey)).toBe('seen');
});
