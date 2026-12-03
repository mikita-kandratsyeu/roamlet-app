import { clickMapTool, mapTool } from './mapControls';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const coordinates = [
  [11.4041, 47.2692, 600],
  [11.405, 47.2697, 620],
  [11.409, 47.27, 630],
  [11.411, 47.271, 610],
];
const fixture = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { summary: { distance: 640, duration: 240 } },
      geometry: { type: 'LineString', coordinates: coordinates.map((point) => point.slice(0, 2)) },
    },
  ],
};
const gpx =
  '<?xml version="1.0"?><gpx version="1.1" creator="Roamlet test" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>Mountain morning</name></metadata><wpt lat="47.2692" lon="11.4041"><name>Meeting point</name></wpt><trk><name>Mountain morning</name><trkseg><trkpt lat="47.2692" lon="11.4041"><ele>600</ele></trkpt><trkpt lat="47.2697" lon="11.405"><ele>620</ele></trkpt></trkseg><trkseg><trkpt lat="47.27" lon="11.409"><ele>630</ele></trkpt><trkpt lat="47.271" lon="11.411"><ele>610</ele></trkpt></trkseg></trk></gpx>';
async function addPoint(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Latitude' }).fill(text);
  await page.getByRole('button', { name: 'Add coordinates', exact: true }).click();
}
async function requestNewRoute(page: Page) {
  const button = page.getByRole('button', { name: 'New route', exact: true });
  if (await button.isVisible()) {
    await button.press('Enter');
    return button;
  }
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (!(await page.getByRole('menu').isVisible())) await menu.click();
  await page.getByRole('menuitem', { name: 'New route', exact: true }).press('Enter');
  return menu;
}
async function createRoute(page: Page) {
  await addPoint(page, '47.2692, 11.4041');
  await addPoint(page, '47.271, 11.411');
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
}
test.beforeEach(async ({ page }) => {
  await page.route('**/__fixtures__/map-style.json', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {
          fixture: {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
            attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          },
        },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#e8efe7' } },
          { id: 'fixture', type: 'circle', source: 'fixture' },
        ],
      },
    }),
  );
  await page.route('https://*.mapbox.com/**', (route) => route.abort());
  // Fixtures are confined to browser tests. Production never substitutes geometry.
  await page.route('https://api.heigit.org/openrouteservice/**', (route) => route.abort());
  await page.route('**/api/route', (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.headers()).toMatchObject({
      accept: 'application/geo+json',
      'content-type': 'application/json',
    });
    expect(request.headers()).not.toHaveProperty('authorization');
    expect(request.postDataJSON()).toMatchObject({ instructions: false, elevation: true });
    return route.fulfill({ json: fixture });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Use my location', exact: true })).toBeEnabled();
  await expect(page.getByTestId('global-map-loader')).toHaveCount(0);
});
test('imports GPX from the planner without a duplicate map action', async ({ page }) => {
  const sheet = page.locator('.mobile-sheet-toggle');
  if ((await sheet.isVisible()) && (await sheet.getAttribute('aria-expanded')) === 'false')
    await sheet.click();
  await expect(page.getByRole('button', { name: 'Import GPX on map' })).toHaveCount(0);
  const importer = page
    .locator('.planner-footer')
    .getByRole('button', { name: 'Import GPX', exact: true });
  await expect(importer).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await importer.click();
  await (
    await chooser
  ).setFiles({
    name: 'planner-import.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  await expect(page.locator('.stat-card').first()).toContainText('0.3 km');
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled();
});

test('export summary shows route metrics and GPX counts without overflowing small screens', async ({
  page,
}, testInfo) => {
  await page.setViewportSize(
    testInfo.project.name === 'mobile'
      ? { width: 320, height: 740 }
      : { width: 1440, height: 1000 },
  );
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'export-details.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  await expect(page.locator('.stat-card')).toHaveCount(6);
  for (const language of ['en', 'ru']) {
    await page.getByRole('button', { name: /^(Menu|Меню)$/ }).click();
    await page
      .getByRole('menuitemradio', { name: language === 'ru' ? 'Русский' : 'English' })
      .click();
    await page.getByRole('button', { name: /^(Export|Экспорт)$/, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: /^(Export route|Экспорт маршрута)$/ });
    const summary = dialog.locator('.export-route-overview');
    await expect(summary.locator('dt')).toHaveCount(8);
    const value = (label: string) =>
      summary.locator('dt').filter({ hasText: label }).locator('xpath=following-sibling::dd');
    await expect(value(language === 'ru' ? 'Точки трека' : 'Track points')).toHaveText('4');
    await expect(value(language === 'ru' ? 'Участки GPX' : 'GPX segments')).toHaveText('2');
    await expect(value(language === 'ru' ? 'Путевые точки' : 'Waypoints')).toHaveText('1');
    await expect(value(language === 'ru' ? 'Набор высоты' : 'Elevation gain')).toHaveText(
      language === 'ru' ? '20 м' : '20 m',
    );
    await expect(dialog.getByRole('textbox')).toBeFocused();
    await summary.scrollIntoViewIfNeeded();
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    for (const cell of await summary.locator('.export-route-details > div').all()) {
      const box = (await cell.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
    await page.screenshot({ path: testInfo.outputPath(`export-details-${language}.png`) });
    await expect(
      dialog.getByRole('button', { name: /^(Download GPX|Скачать GPX)$/ }),
    ).toBeEnabled();
    const strava = dialog.locator('summary').filter({
      hasText: language === 'ru' ? 'Как импортировать в Strava' : 'How to import into Strava',
    });
    await expect(strava.locator('..')).not.toHaveAttribute('open');
    await strava.click();
    await expect(strava.locator('..')).toHaveAttribute('open');
    const instructions = dialog.getByRole('link', {
      name: language === 'ru' ? 'Инструкция по импорту в Strava' : 'Strava import instructions',
    });
    await expect(instructions).toHaveAttribute(
      'href',
      'https://support.strava.com/en-us/articles/15402061-how-do-i-create-a-route-from-a-gpx-file',
    );
    await expect(instructions).toHaveAttribute('rel', 'noopener noreferrer');
    await instructions.scrollIntoViewIfNeeded();
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath(`export-strava-${language}.png`) });
    await dialog.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('manual drawing uses one ruler tool, direct map points and local undo without Directions', async ({
  page,
}) => {
  const directions: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/route') directions.push(request.url());
  });
  const tool = await mapTool(page, 'Manual drawing');
  await expect(tool).toHaveCount(1);
  await expect(await mapTool(page, 'Reset north')).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Manual', exact: true })).toHaveCount(0);
  await tool.click();
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Route style' })).toHaveCount(0);
  const canvas = page.locator('.maplibregl-canvas');
  await expect(canvas).toHaveCSS('cursor', 'crosshair');
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.65, box.y + box.height * 0.15);
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.2);
  await expect(page.locator('.waypoint-marker')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Export route', exact: true })
    .getByRole('button', { name: 'Download GPX', exact: true })
    .click();
  const xml = await readFile((await (await download).path())!, 'utf8');
  expect(xml.match(/<trkpt\s/g)).toHaveLength(2);
  expect(xml).not.toContain('Routing by Mapbox');
  expect(xml).not.toContain('Routing by openrouteservice');
  await canvas.focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.waypoint-marker')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeDisabled();
  await clickMapTool(page, 'Undo');
  await expect(page.locator('.waypoint-marker')).toHaveCount(0);
  expect(directions).toEqual([]);
});

test('roadbook print media shows only the A4 route sheet', async ({ page }) => {
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'roadbook.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  const exportButton = page.getByRole('button', { name: 'Export', exact: true });
  await exportButton.click();
  const dialog = page.getByRole('dialog', { name: 'Export route', exact: true });
  await dialog.getByRole('button', { name: 'Export format', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Roadbook', exact: true }).click();
  const sheet = page.locator('.roadbook-print-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Mountain morning' })).toBeVisible();
  await expect(sheet.getByText('Meeting point')).toBeVisible();
  await expect(
    sheet.getByRole('img', { name: 'Elevation profile from 600 to 630 m' }),
  ).toBeVisible();
  await expect(page.locator('body')).toHaveClass(/roamlet-roadbook-printing/);

  await page.emulateMedia({ media: 'print' });
  await expect(sheet).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Print roadbook' })).toBeHidden();
  await expect(dialog.locator('.dialog-header')).toBeHidden();
  await expect(sheet).toHaveCSS('color', 'rgb(23, 59, 48)');
  await page.emulateMedia({ media: 'screen' });
});

test('export dialog edits a safe filename, keeps Komoot help collapsed and restores focus', async ({
  page,
}) => {
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'mountain.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  const exportButton = page.getByRole('button', { name: 'Export', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Export route', exact: true });
  let downloads = 0;
  page.on('download', () => downloads++);
  await exportButton.click();
  await expect(dialog).toBeVisible();
  const filename = dialog.getByRole('textbox', { name: 'File name', exact: true });
  await expect(filename).toBeEditable();
  const summary = dialog.locator('summary').filter({ hasText: 'How to import into Komoot' });
  const guide = summary.locator('..');
  await expect(summary).toBeVisible();
  await expect(guide).not.toHaveAttribute('open');
  const helpLink = guide.getByRole('link');
  await expect(helpLink).not.toBeVisible();
  await summary.focus();
  await summary.press('Enter');
  await expect(guide).toHaveAttribute('open');
  await expect(helpLink).toBeVisible();
  const helpUrl = new URL((await helpLink.getAttribute('href'))!);
  expect(helpUrl.protocol).toBe('https:');
  expect(helpUrl.hostname).toBe('support.komoot.com');
  expect(helpUrl.pathname).toMatch(/^\/hc\/en-us\/articles\/\d+/);
  expect(downloads).toBe(0);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(exportButton).toBeFocused();
  expect(downloads).toBe(0);

  await exportButton.click();
  await expect(dialog).toBeVisible();
  await expect(guide).not.toHaveAttribute('open');
  await filename.fill('  Ridge / walk:?  ');
  await expect(filename).toHaveValue('  Ridge / walk:?  ');
  expect(downloads).toBe(0);
  const pending = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download GPX', exact: true }).click();
  const download = await pending;
  await expect(dialog).not.toBeVisible();
  await expect(exportButton).toBeFocused();
  expect(downloads).toBe(1);
  const suggestedFilename = download.suggestedFilename();
  expect(suggestedFilename).toMatch(/^Ridge[ _-]+walk[ _-]*\.gpx$/);
  expect(suggestedFilename).not.toMatch(/[<>:"/\\|?*]/);
  expect([...suggestedFilename].every((character) => character.charCodeAt(0) >= 32)).toBe(true);
  expect(suggestedFilename).toBe(suggestedFilename.trim());
  const xml = await readFile((await download.path())!, 'utf8');
  expect(xml.match(/<trkseg>/g)).toHaveLength(2);
  expect(xml.match(/<trkpt\s/g)).toHaveLength(4);
  expect(xml).toContain('Mountain morning');
});

test('manual controls keep logical order and remain reachable at 320px in Russian', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await clickMapTool(page, 'Manual drawing');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Dark', exact: true }).click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Русский', exact: true }).click();
  const tool = await mapTool(page, 'Ручное рисование');
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  await expect(tool).toHaveCSS('background-color', 'rgb(155, 197, 167)');
  const controls = page.getByRole('group', { name: 'Управление картой', exact: true });
  await expect(controls.getByRole('button')).toHaveCount(3);
  const panel = page.getByRole('dialog', { name: 'Управление картой', exact: true });
  const buttons = panel.getByRole('button');
  await expect(buttons).toHaveCount(7);
  for (const button of await buttons.all()) {
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('manual routes retain exact points when saved, reopened and edited', async ({ page }) => {
  const directions: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/route') directions.push(request.url());
  });
  await clickMapTool(page, 'Manual drawing');
  await addPoint(page, '47.2692, 11.4041');
  await addPoint(page, '47.271, 11.411');
  await page.getByRole('button', { name: 'Save route', exact: true }).click();
  await page.getByRole('textbox', { name: 'Route name' }).fill('Manual afternoon');
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'My routes', exact: true }).click();
  await page.getByRole('button', { name: 'Open Manual afternoon', exact: true }).click();
  await page.getByRole('button', { name: 'Edit waypoints', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await addPoint(page, '47.273, 11.413');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Export route', exact: true })
    .getByRole('button', { name: 'Download GPX', exact: true })
    .click();
  const xml = await readFile((await (await download).path())!, 'utf8');
  expect(xml.match(/<trkpt\s/g)).toHaveLength(3);
  expect(xml).toContain('lat="47.273" lon="11.413"');
  expect(directions).toEqual([]);
});

test('global map loader covers the viewport and releases controls after loading', async ({
  page,
}) => {
  let release: () => void = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/__fixtures__/map-style.json', async (route) => {
    await waiting;
    await route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#e8efe7' } },
        ],
      },
    });
  });
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    const loader = page.getByTestId('global-map-loader');
    await expect(loader).toBeVisible();
    await expect(loader).toHaveCSS('position', 'fixed');
    const size = await loader.boundingBox();
    const viewport = page.viewportSize()!;
    expect(size).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height });
    await expect(page.locator('#root')).toHaveAttribute('inert');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.global-map-loader__orbit')).toHaveCSS('animation-name', 'none');
    release();
    await expect(loader).toHaveCount(0);
    await expect(page.locator('#root')).not.toHaveAttribute('inert');
    await expect(page.getByRole('button', { name: 'Use my location', exact: true })).toBeEnabled();
  } finally {
    release();
  }
});
test('creates, recalculates, saves, reloads, reopens and exports actual returned points', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await createRoute(page);
  await page.getByRole('button', { name: 'Reverse', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Save route', exact: true }).click();
  await page.getByRole('textbox', { name: 'Route name' }).fill('Weekend escape');
  await page.getByRole('textbox', { name: /Description/ }).fill('Along the river');
  await page.getByRole('button', { name: 'Save to library' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'My routes' }).click();
  await page.getByRole('button', { name: 'Open Weekend escape', exact: true }).click();
  await expect(page.locator('.planner')).toContainText('Weekend escape');
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  await page
    .getByRole('dialog', { name: 'Export route', exact: true })
    .getByRole('button', { name: 'Download GPX', exact: true })
    .click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe('Weekend escape.gpx');
  const text = await readFile((await download.path())!, 'utf8');
  expect(text.match(/<trkpt\s/g)).toHaveLength(coordinates.length);
  for (const c of coordinates) {
    expect(text).toContain(`lat="${c[1]}"`);
    expect(text).toContain(`lon="${c[0]}"`);
  }
  expect(text).toContain('Weekend escape');
  expect(text).toContain('Along the river');
  expect(text).not.toContain('<ele>');
  expect(errors).toEqual([]);
});
test('imports multiple segments, preserves GPX geometry and errors gracefully', async ({
  page,
}) => {
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'mountain.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  await expect(page.locator('.planner')).toContainText('Mountain morning');
  const snapshot = page.locator('.snapshot-notice');
  const edit = page.getByRole('button', { name: 'Edit waypoints', exact: true });
  await expect(snapshot).toContainText('Original geometry preserved');
  await expect(snapshot).toHaveCSS('padding', '12px');
  await expect(snapshot).toHaveCSS('border-radius', '8px');
  await expect(snapshot.locator('button')).toHaveCount(0);
  await expect(edit).toHaveCSS('height', '44px');
  await expect
    .poll(async () => {
      const noticeBox = await snapshot.boundingBox();
      const editBox = await edit.boundingBox();
      return Math.abs(editBox!.y - noticeBox!.y - noticeBox!.height - 10);
    })
    .toBeLessThan(1);
  expect((await edit.boundingBox())!.width).toBeCloseTo((await snapshot.boundingBox())!.width, 0);
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  await page
    .getByRole('dialog', { name: 'Export route', exact: true })
    .getByRole('button', { name: 'Download GPX', exact: true })
    .click();
  const text = await readFile((await (await downloaded).path())!, 'utf8');
  expect(text.match(/<trkseg>/g)).toHaveLength(2);
  expect(text.match(/<trkpt\s/g)).toHaveLength(4);
  expect(text).toContain('Meeting point');
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'broken.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from('<gpx><trk><'),
  });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.planner')).toContainText('Mountain morning');
});
test('edits names, duplicates, filters and confirms deletion', async ({ page }) => {
  await createRoute(page);
  await page.getByRole('button', { name: 'Save route', exact: true }).click();
  await page.getByRole('textbox', { name: 'Route name' }).fill('First route');
  await page.getByRole('button', { name: 'Save to library' }).click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'My routes' }).click();
  await page.getByRole('button', { name: 'More actions for First route', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit First route', exact: true }).click();
  await page.getByRole('textbox', { name: 'Route name' }).fill('River route');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'More actions for River route', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Duplicate River route', exact: true }).click();
  await expect(page.locator('.library-route')).toHaveCount(2);
  await page.getByRole('textbox', { name: 'Search saved routes' }).fill('not found');
  await expect(page.getByText('No matching routes', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Search saved routes' }).clear();
  await page.getByRole('button', { name: 'More actions for River route', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete River route', exact: true }).click();
  await expect(page.getByText(/This cannot be undone/)).toBeVisible();
  await page.getByRole('button', { name: 'Keep route' }).click();
  await expect(page.locator('.library-route')).toHaveCount(2);
  await page.getByRole('button', { name: 'More actions for River route', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete River route', exact: true }).click();
  await page.getByRole('button', { name: 'Delete route', exact: true }).click();
  await expect(page.locator('.library-route')).toHaveCount(1);
});
test('coordinate input replaces paid search; hiking and service failures are honest', async ({
  page,
}) => {
  const paidRequests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.includes('/search/geocode/') || url.pathname.includes('terrain-rgb'))
      paidRequests.push(url.pathname);
  });
  await page.getByRole('textbox', { name: 'Latitude' }).fill('Innsbruck');
  await page.getByRole('button', { name: 'Add coordinates', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByText('Enter a number, for example 47.26.')).toBeVisible();
  await addPoint(page, '47.2692, 11.4041');
  await page.getByRole('radio', { name: 'Hiking', exact: true }).click();
  const request = page.waitForRequest('**/api/route');
  await addPoint(page, '47.271, 11.411');
  const hikingRequest = await request;
  expect(hikingRequest.method()).toBe('POST');
  expect(hikingRequest.postDataJSON()).toEqual({
    profile: 'foot-hiking',
    coordinates: [
      [11.4041, 47.2692],
      [11.411, 47.271],
    ],
    instructions: false,
    elevation: true,
  });
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled();
  await page.route('**/api/route', (route) =>
    route.fulfill({ status: 429, json: { error: { message: 'quota' } } }),
  );
  await addPoint(page, '47.28, 11.42');
  await expect(page.getByRole('alert')).toContainText(
    'The routing service has reached its request limit. Try again later or draw a route manually.',
  );
  await expect(page.getByRole('button', { name: 'Export' })).toBeDisabled();
  expect(paidRequests).toEqual([]);
});
test('round trips route intermediate points with bounded search; responsive controls stay reachable', async ({
  page,
}, testInfo) => {
  await page.getByRole('radio', { name: 'Round trip', exact: true }).click();
  await addPoint(page, '47.2692, 11.4041');
  let attempts = 0;
  await page.route('**/api/route', async (route) => {
    attempts += 1;
    const points = route.request().postDataJSON().coordinates;
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({
      profile: 'cycling-regular',
      coordinates: points,
      instructions: false,
      elevation: true,
    });
    expect(points).toHaveLength(4);
    expect(points[0]).toEqual(points[3]);
    const loop = [coordinates[0], coordinates[1], coordinates[2], coordinates[0]];
    await route.fulfill({
      json: {
        ...fixture,
        features: [
          {
            ...fixture.features[0],
            geometry: { type: 'LineString', coordinates: loop.map((point) => point.slice(0, 2)) },
          },
        ],
      },
    });
  });
  await page.getByRole('button', { name: 'Find round trips' }).click();
  await expect(page.getByRole('button', { name: /Option 1/ })).toBeVisible();
  await expect(page.locator('.loop-planner .alternatives button')).toHaveCount(1);
  expect(attempts).toBeGreaterThan(0);
  expect(attempts).toBeLessThanOrEqual(6);
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled();
  if (testInfo.project.name === 'mobile') {
    await page.locator('.mobile-sheet-toggle').click();
    await expect(page.locator('.planner-scroll')).not.toBeVisible();
    await expect(page.locator('.planner-footer')).not.toBeVisible();
    await expect(page.locator('.mobile-sheet-toggle')).toContainText('km');
    await expect(page.getByRole('button', { name: 'Use my location' })).toBeVisible();
    await page.locator('.mobile-sheet-toggle').click();
    await expect(page.getByRole('button', { name: 'Export' })).toBeVisible();
  }
  if (testInfo.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 740 });
  for (const language of ['en', 'ru']) {
    await page.getByRole('button', { name: /^(Menu|Меню)$/ }).click();
    await page.getByRole('menuitemradio', { name: language === 'ru' ? 'Русский' : 'English' }).click();
    const card = page.locator('.loop-planner .alternatives button');
    await expect(card).toContainText(language === 'ru' ? 'Длина маршрута:' : 'Actual distance:');
    await expect(card.locator('.route-distance-delta')).toContainText(
      language === 'ru' ? 'Отклонение от цели:' : 'Difference from target:',
    );
    await expect(card.locator('.route-distance-delta')).toContainText(/-\d/);
    await expect(card.locator('.route-distance-delta')).toContainText('%');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await card.scrollIntoViewIfNeeded();
      expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      expect(
        await page
          .locator('.planner-scroll')
          .evaluate((element) => element.scrollWidth <= element.clientWidth),
      ).toBe(true);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`round-trip-${language}-${colorScheme}.png`),
      });
    }
  }
  await expect(
    page.locator('.maplibregl-ctrl-attrib').getByRole('link', { name: 'OpenStreetMap' }),
  ).toBeVisible();
});

test('Manrope loads Latin and Cyrillic faces and keeps Russian controls within a 320px viewport', async ({
  page,
}) => {
  const statuses = await page.evaluate(async () =>
    (await document.fonts.load('400 16px "Manrope Variable"', 'Маршрут Route')).map(
      (face) => face.status,
    ),
  );
  expect(statuses.length).toBeGreaterThanOrEqual(2);
  expect(statuses.every((status) => status === 'loaded')).toBe(true);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Русский' }).click();
  await expect(page.getByRole('menu')).not.toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  for (const element of [
    page.locator('body'),
    page.getByRole('textbox', { name: 'Широта' }),
    page.getByRole('menuitem', { name: 'Мои маршруты' }),
    page.locator('.maplibregl-map'),
  ]) {
    await expect(element).toHaveCSS('font-family', /Manrope Variable/);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('header supports desktop creation and an accessible compact menu', async ({
  page,
}, testInfo) => {
  const trigger = page.getByRole('button', { name: 'Menu', exact: true });
  const compact = testInfo.project.name === 'mobile';
  await expect(page.getByRole('banner').getByRole('button', { includeHidden: false })).toHaveCount(
    compact ? 1 : 2,
  );
  const firstItem = page.getByRole('menuitem', {
    name: compact ? 'New route' : 'My routes',
    exact: true,
  });
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'My routes', exact: true }),
  ).toHaveCount(0);
  const controls = compact
    ? [trigger]
    : [trigger, page.getByRole('button', { name: 'New route', exact: true })];
  for (const control of controls) {
    const bounds = await control.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(44);
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
  }
  await trigger.click();
  await expect(firstItem).toBeFocused();
  const preferences = page.getByRole('menu');
  await expect(preferences).toHaveCSS('width', '338px');
  await expect(firstItem).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const selectedLanguage = page.getByRole('menuitemradio', { name: 'English' });
  await expect(selectedLanguage.locator('.preference-check')).toBeVisible();
  await expect(selectedLanguage.locator(':scope > span').first()).toHaveCSS('display', 'none');
  const row = await selectedLanguage.boundingBox();
  const check = await selectedLanguage.locator('.preference-check').boundingBox();
  expect(Math.abs(row!.x + row!.width - check!.x - check!.width - 12)).toBeLessThan(1);
  await expect(preferences.locator('.header-menu-note')).toHaveCount(2);
  await expect(preferences.getByRole('menuitem', { name: 'Reset settings', exact: true })).toHaveCSS(
    'justify-content',
    'normal',
  );
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: 'Help and data sources' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(firstItem).toBeFocused();
  if (compact) {
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'My routes' })).toBeFocused();
  }
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Русский' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'English' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('menu')).not.toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(firstItem).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('menu')).not.toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.closest('.header-menu') === null)).toBe(
    true,
  );
  await trigger.click();
  await page.locator('.planner-scroll').click({ position: { x: 8, y: 8 } });
  await expect(page.getByRole('menu')).not.toBeVisible();
  await trigger.click();
  await page.getByRole('menuitem', { name: 'Help and data sources' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('menuitemradio', { name: 'Русский' }).click();
  await expect(page.getByRole('menu')).not.toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  if (testInfo.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 740 });
  if (!compact)
    await expect(page.getByRole('button', { name: 'Новый маршрут', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Русский' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  const panel = await page.getByRole('menu').boundingBox();
  expect(panel?.x).toBeGreaterThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(page.getByRole('menu')).not.toBeVisible();
  await createRoute(page);
  await trigger.click();
  const creationFocus = await requestNewRoute(page);
  await expect(page.getByRole('menu')).not.toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Leave this route?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(creationFocus).toBeFocused();
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled();
});

test('focus indicators are single and keyboard focus follows fields, dialogs, library actions and map controls', async ({
  page,
}) => {
  const search = page.getByRole('textbox', { name: 'Latitude' });
  await search.fill('Innsbruck');
  await expect(search).toHaveCSS('outline-style', 'none');
  await expect(search).toHaveCSS('box-shadow', /0px 0px 0px 3px/);
  await expect(page.locator('.coordinate-entry')).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: 'Longitude' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Add coordinates', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Add coordinates', exact: true })).toHaveCSS(
    'outline-width',
    '2px',
  );
  await expect(page.locator('.coordinate-entry')).toHaveCSS('outline-style', 'none');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.press('ArrowDown');
  const menuLibrary = page.getByRole('menuitem', { name: 'My routes' });
  const firstMenuItem = page.getByRole('menu').getByRole('menuitem').first();
  await firstMenuItem.press('Home');
  await expect(firstMenuItem).toBeFocused();
  if (!(await menuLibrary.evaluate((element) => element === document.activeElement))) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(menuLibrary).toBeFocused();
  await expect(menuLibrary).toHaveCSS('outline-offset', '-2px');
  await page.getByRole('menuitem', { name: 'My routes' }).press('Enter');
  const librarySearch = page.getByRole('textbox', { name: 'Search saved routes' });
  await expect(librarySearch).toBeFocused();
  await expect(page.locator('.library-search')).toHaveCSS('outline-style', 'none');
  await expect(page.locator('.library-search')).toHaveCSS('box-shadow', /0px 0px 0px 3px/);
  await expect(librarySearch).toHaveCSS('outline-style', 'none');
  await expect(librarySearch).toHaveCSS('box-shadow', 'none');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Back to map', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeFocused();
  await createRoute(page);
  const newRoute = await requestNewRoute(page);
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toHaveCSS(
    'outline-offset',
    '-4px',
  );
  await page.keyboard.press('Enter');
  await expect(newRoute).toBeFocused();
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled();
  const save = page.getByRole('button', { name: 'Save route', exact: true });
  await save.press('Enter');
  const name = page.getByRole('textbox', { name: 'Route name' });
  await expect(name).toBeFocused();
  await expect(name).toHaveCSS('outline-style', 'none');
  await expect(name).toHaveCSS('box-shadow', /0px 0px 0px 3px/);
  await page.keyboard.press('Tab');
  const description = page.getByRole('textbox', { name: /Description/ });
  await expect(description).toBeFocused();
  await expect(description).toHaveCSS('outline-style', 'none');
  await expect(description).toHaveCSS('box-shadow', /0px 0px 0px 3px/);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(save).toBeFocused();
  await save.press('Enter');
  await name.fill('Focus trip');
  await page.getByRole('button', { name: 'Save to library' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(save).toBeFocused();
  await menu.press('ArrowDown');
  await page.getByRole('menuitem', { name: 'My routes' }).press('Enter');
  await expect(librarySearch).toBeFocused();
  const more = page.getByRole('button', { name: 'More actions for Focus trip' });
  await expect(more).toBeVisible();
  for (let step = 0; step < 20; step++) {
    if (await more.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
  const edit = page.getByRole('menuitem', { name: 'Edit Focus trip' });
  await expect(edit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(name).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: 'Description', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(more).toBeFocused();
  await more.press('Enter');
  const remove = page.getByRole('menuitem', { name: 'Delete Focus trip' });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(remove).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Keep route' })).toBeFocused();
  await page.getByRole('button', { name: 'Keep route' }).click();
  await expect(more).toBeFocused();
  await more.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Delete route', exact: true }).click();
  await expect(more).not.toBeVisible();
  await expect(librarySearch).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  const zoom = await mapTool(page, 'Zoom in');
  await page.keyboard.press('Tab');
  await zoom.focus();
  await expect(zoom).toHaveCSS('outline-width', '2px');
  await expect(zoom).toHaveCSS('outline-offset', '-2px');
  await expect(zoom).toHaveCSS('box-shadow', 'none');
  const tools = page.getByRole('dialog', { name: 'Map controls', exact: true });
  if (await tools.isVisible()) await tools.press('Escape');
  await page.locator('.maplibregl-canvas').focus();
  await expect(page.locator('.maplibregl-canvas')).toHaveCSS('outline-width', '2px');
  await expect(page.locator('.maplibregl-canvas')).toHaveCSS('outline-offset', '-3px');
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(page.locator(':root')).toHaveCSS('--focus-ring', 'Highlight');
  await mapTool(page, 'Zoom in');
  await page.keyboard.press('Tab');
  await zoom.focus();
  await expect(zoom).toHaveCSS('outline-style', 'solid');
});

test('persists light and dark themes across reloads and themes dialogs and map controls', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await page.getByRole('menuitemradio', { name: 'Dark', exact: true }).click();
  await expect(page.getByRole('menu')).not.toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const darkSurface = await page
    .locator('.app-header')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await menu.click();
  await expect(page.getByRole('menuitemradio', { name: 'Dark', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByRole('menuitem', { name: 'Help and data sources' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCSS('background-color', darkSurface);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole('menuitemradio', { name: 'Light', exact: true }).click();
  await expect(page.getByRole('menu')).not.toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect
    .poll(() =>
      page.locator('.app-header').evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    .not.toBe(darkSurface);
  await menu.click();
  await page.getByRole('menuitemradio', { name: 'System', exact: true }).click();
  await expect(page.getByRole('menu')).not.toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  const viewport = page.viewportSize()!;
  expect(await page.locator('body').evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    viewport.width,
  );
  const zoom = await mapTool(page, 'Zoom in');
  await expect(zoom).toHaveAttribute('data-slot', 'button');
  const bounds = await zoom.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(44);
  expect(bounds?.height).toBeGreaterThanOrEqual(44);
});

test('uses subtle surface motion and respects reduced-motion preferences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(page.locator('.planner-heading')).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCSS('animation-name', 'surface-open');
  await page.getByRole('menuitem', { name: 'Help and data sources' }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('animation-name', 'surface-open');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByRole('dialog')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.planner-heading')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.planner')).toHaveCSS('transition-duration', '0s');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('centers the saved-route empty-state icon above its text', async ({ page }) => {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'My routes' }).click();
  await expect(page.getByRole('heading', { name: 'No saved routes yet' })).toBeVisible();
  const empty = await page.locator('.library-empty').boundingBox();
  const icon = await page.locator('.library-empty > svg').boundingBox();
  expect(empty).not.toBeNull();
  expect(icon).not.toBeNull();
  expect(Math.abs(icon!.x + icon!.width / 2 - (empty!.x + empty!.width / 2))).toBeLessThan(1);
});

test('planner disclosure rows have uniform spacing and chevrons', async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name === 'mobile'
    ? { width: 390, height: 900 } : { width: 1440, height: 1000 });
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'spacing.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx),
  });
  const sheet = page.locator('.mobile-sheet-toggle');
  if ((await sheet.isVisible()) && (await sheet.getAttribute('aria-expanded')) === 'false')
    await sheet.click();
  const elevation = page.locator('.elevation-box');
  if ((await elevation.getAttribute('open')) !== null) await elevation.locator('summary').click();
  const rows = page.locator('.planner-scroll > .personal-time-section, .planner-scroll > .planner-details, .planner-scroll > .statistics > .time-explanation, .planner-scroll > .statistics > .elevation-box');
  await expect(rows).toHaveCount(5);
  for (const row of await rows.all()) {
    await expect(row).not.toHaveAttribute('open');
    await expect(row).toHaveCSS('padding-top', '8px');
    await expect(row).toHaveCSS('padding-bottom', '8px');
    await expect(row).toHaveCSS('margin-top', '0px');
    await expect(row.locator(':scope > summary')).toHaveCSS('min-height', '44px');
    const box = (await row.boundingBox())!;
    expect(box.height).toBeCloseTo(61, 0);
  }
  const geometry = await rows.evaluateAll((elements) => elements.map((element) => {
    const row = element.getBoundingClientRect();
    const toggle = element.querySelector(':scope > summary .disclosure-toggle')!.getBoundingClientRect();
    return { left: row.left, right: row.right, toggleRight: toggle.right };
  }));
  for (const row of geometry) {
    expect(row.left).toBeCloseTo(geometry[0].left, 0);
    expect(row.right).toBeCloseTo(geometry[0].right, 0);
    expect(row.toggleRight).toBeCloseTo(geometry[0].toggleRight, 0);
  }
});

test('route overview precedes collapsed details and settings survive disclosure toggles', async ({ page }) => {
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'overview.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx),
  });
  const sheet = page.locator('.mobile-sheet-toggle');
  if ((await sheet.isVisible()) && (await sheet.getAttribute('aria-expanded')) === 'false')
    await sheet.click();
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled();
  await page.getByRole('radio', { name: 'Cycling', exact: true }).click();
  const statistics = page.locator('.planner .statistics');
  const settings = page.locator('.personal-time-section');
  await expect(statistics).toBeVisible();
  await expect(settings).not.toHaveAttribute('open');
  await expect(page.locator('.planner-details')).toHaveCount(2);
  for (const details of await page.locator('.planner-details').all())
    await expect(details).not.toHaveAttribute('open');
  expect(await statistics.evaluate((element) =>
    Boolean(element.compareDocumentPosition(document.querySelector('.personal-time-section')!)
      & Node.DOCUMENT_POSITION_FOLLOWING),
  )).toBe(true);
  await expect(page.locator('.planner-route-status')).toHaveCount(1);
  await settings.locator('summary').press('Enter');
  const speed = page.getByLabel('Personal speed (km/h)', { exact: true });
  await speed.fill('12.5');
  await speed.press('Tab');
  await settings.locator('summary').click();
  await expect(speed).not.toBeVisible();
  await settings.locator('summary').click();
  await expect(speed).toHaveValue('12.5');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Русский', exact: true }).click();
  await expect(settings).toHaveAttribute('open');
  await expect(page.getByLabel('Личная скорость (км/ч)', { exact: true })).toHaveValue('12.5');
  await page.locator('.planner-details > summary').filter({ hasText: 'Расписание маршрута' }).press('Enter');
  await expect(page.locator('.route-schedule')).toBeVisible();
  await expect(page.locator('.planner-route-status')).toHaveCount(1);
  expect(await page.locator('.planner-scroll').evaluate((element) =>
    element.scrollWidth <= element.clientWidth,
  )).toBe(true);
});

test('planner never scrolls horizontally with long content, elevation and viewport changes', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'long-route.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx.replaceAll('Mountain morning', 'LongRouteName'.repeat(30))),
  });
  await expect(page.locator('.planner .elevation-box')).toHaveCount(1);
  for (const language of ['en', 'ru']) {
    await page.getByRole('button', { name: /^(Menu|Меню)$/ }).click();
    await page
      .getByRole('menuitemradio', { name: language === 'ru' ? 'Русский' : 'English', exact: true })
      .click();
    for (const width of [320, 390, 700, 844, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const sheet = page.locator('.mobile-sheet-toggle');
      if ((await sheet.isVisible()) && (await sheet.getAttribute('aria-expanded')) === 'false')
        await sheet.click();
      for (const open of [true, false]) {
        const profile = page.locator('.planner .elevation-box');
        if (((await profile.getAttribute('open')) !== null) !== open)
          await profile.locator('summary').click();
        await expect
          .poll(() =>
            page.locator('.planner, .planner-scroll, .planner-footer, .elevation-box').evaluateAll(
              (elements) =>
                elements
                  .filter((element) => element.scrollWidth > element.clientWidth)
                  .map((element) => element.className),
            ),
          )
          .toEqual([]);
        await expect(page.locator('.planner-scroll')).toHaveCSS('overflow-x', 'hidden');
        expect(
          await page.locator('.planner-scroll').evaluate((element) => {
            element.scrollLeft = 100;
            return element.scrollLeft;
          }),
        ).toBe(0);
      }
    }
  }
  await page.setViewportSize({ width: 320, height: 900 });
  await page.context().setOffline(true);
  await expect(page.locator('.workspace-offline')).toBeVisible();
  await expect
    .poll(() => page.locator('.planner-scroll').evaluate((element) => element.scrollWidth - element.clientWidth))
    .toBeLessThanOrEqual(0);
});

test('offline outline separates the legend, explanation, and actions', async ({ page, isMobile }) => {
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'outline.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  await expect(page.locator('.planner h1')).toHaveText('Mountain morning');
  await page.context().setOffline(true);
  const map = page.getByRole('region', { name: 'Interactive route map' });
  await expect(map.getByRole('img', { name: 'Offline route outline' })).toBeVisible();
  await expect(map.locator('figcaption')).toHaveCSS('padding-top', isMobile ? '8px' : '12px');
  await expect(map.getByRole('status')).toHaveCSS('row-gap', isMobile ? '16px' : '28px');
  const retry = map.getByRole('button', { name: 'Retry map' });
  await expect(retry).toHaveCSS('min-height', '44px');
  await retry.scrollIntoViewIfNeeded();
  await expect(retry).toBeInViewport();
});

test('the collapsed planner shows the current route summary and reopens by keyboard', async ({
  page,
  isMobile,
}) => {
  const hide = page.getByRole('button', { name: 'Hide planner', exact: true });
  const show = page.getByRole('button', { name: 'Show planner', exact: true });
  if (await show.isVisible()) await show.click();
  await hide.click();
  await expect(show).toHaveAccessibleDescription(/Start with two points on the map/);
  await show.press('Enter');
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'heights.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  await expect(page.locator('.planner h1')).toHaveText('Mountain morning');
  await hide.click();
  await expect(show).toHaveAccessibleDescription(/Mountain morning 0\.3 km · .+/);
  await expect(show).toBeFocused();
  await show.press('Enter');
  if (isMobile) await expect(hide).toHaveAttribute('aria-expanded', 'true');
  else await expect(hide).toBeFocused();
  await expect(page.locator('#planner-scroll')).toBeVisible();
});

test('matches Figma planner geometry while preserving branding and responsive elevation', async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === 'mobile';
  await page.setViewportSize(mobile ? { width: 390, height: 1100 } : { width: 1440, height: 1000 });
  await expect(page.locator('.brand-mark img')).toHaveAttribute('src', '/icon.svg');
  await expect(page.locator('.brand-wordmark')).toHaveText('Roamlet');
  await expect(page.locator('.app-header')).toHaveCSS('height', '64px');
  const actions = await page.locator('.route-actions').boundingBox();
  const importButton = await page.locator('.planner-footer .import-action').boundingBox();
  expect(importButton!.y).toBeCloseTo(actions!.y, 1);
  expect(importButton!.width).toBe(44);
  expect(importButton!.height).toBe(actions!.height);
  await expect(page.locator('.route-actions')).toHaveCSS('gap', '8px');
  await expect(page.locator('.planner-footer .import-action')).toHaveCSS('height', '44px');
  await createRoute(page);
  await expect(page.locator('.elevation-box')).toHaveCount(0);
  await expect(page.getByText('Elevation gain', { exact: true })).toHaveCount(0);
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'heights.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(gpx),
  });
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  if (mobile) {
    const header = page.getByRole('button', { name: 'Hide planner', exact: true });
    await expect(header).toBeVisible();
    await expect(header).toHaveAccessibleDescription(/Mountain morning 0.3 km/);
  } else await expect(page.getByRole('heading', { name: 'Mountain morning' })).toBeVisible();
  await expect(page.locator('.planner')).toHaveCSS('width', mobile ? '390px' : '420px');
  if (mobile) {
    await expect(page.locator('.elevation-box')).not.toHaveAttribute('open');
    await expect(page.locator('.statistics .elevation-box')).toHaveCount(1);
    await page.locator('.mobile-sheet-toggle').click();
    await expect(page.locator('.planner-footer')).not.toBeVisible();
    if ((await page.locator('.mobile-sheet-toggle').getAttribute('aria-expanded')) === 'false')
      await page.locator('.mobile-sheet-toggle').click();
    await expect(page.locator('.elevation-preview')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('collapsed-elevation-preview.png') });
  } else {
    await expect(page.locator('.planner .statistics .elevation-box')).toHaveAttribute('open');
    await expect(page.locator('#map-elevation-root')).toHaveCount(0);
    const summary = page.locator('.elevation-box summary');
    await expect(summary).toHaveText('Elevation profile');
    await expect(summary.locator('.elevation-toggle')).toHaveCSS('width', '32px');
    expect(await summary.evaluate((element) => getComputedStyle(element, '::after').content)).toBe(
      'none',
    );
    await summary.click();
    await expect(page.locator('.elevation-box')).not.toHaveAttribute('open');
    await expect(page.locator('.elevation-chart')).not.toBeVisible();
    await expect(summary.locator('.elevation-preview')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('collapsed-elevation-preview.png') });
    await summary.press('Enter');
    await expect(page.locator('.elevation-preview')).toHaveCount(0);
    await expect(page.locator('.elevation-box')).toHaveAttribute('open');
    await expect(page.locator('.elevation-chart')).toBeVisible();
    await page.getByRole('button', { name: 'Hide planner' }).click();
    await expect(page.locator('.planner .elevation-box')).not.toBeVisible();
    await page.getByRole('button', { name: 'Show planner' }).click();
    await expect(page.locator('.planner .elevation-box')).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('planner header stays visible while its guidance and controls scroll', async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === 'mobile';
  await page.setViewportSize(mobile ? { width: 390, height: 740 } : { width: 1440, height: 650 });
  await page
    .getByRole('button', { name: mobile ? 'Draw a route manually' : 'Manual drawing', exact: true })
    .click();
  const header = page.locator(mobile ? '.mobile-sheet-toggle' : '.planner-heading');
  const scroll = page.locator('.planner-scroll');
  const status = page.locator('.planner-route-status');
  for (const language of ['en', 'ru']) {
    await page.getByRole('button', { name: /^(Menu|Меню)$/ }).click();
    await page
      .getByRole('menuitemradio', { name: language === 'ru' ? 'Русский' : 'English' })
      .click();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await scroll.evaluate((element) => {
        element.scrollTop = 0;
      });
      const headerBefore = await header.boundingBox();
      const statusBefore = await status.boundingBox();
      await scroll.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await expect.poll(() => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      expect(await header.boundingBox()).toEqual(headerBefore);
      expect((await status.boundingBox())!.y).toBeLessThan(statusBefore!.y);
      await expect(header).toBeInViewport();
      const surface = mobile ? page.locator('.mobile-sheet-header') : header;
      await expect(surface).toHaveCSS('border-bottom-width', '1px');
      await expect(surface).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
  }
  if (mobile) {
    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
  } else {
    await page.getByRole('button', { name: 'Скрыть планировщик', exact: true }).click();
    await expect(header).not.toBeVisible();
    await page.getByRole('button', { name: 'Показать планировщик', exact: true }).click();
    await expect(header).toBeVisible();
  }
});

test('point edits preserve the camera and location does not add stops', async ({
  page,
  context,
}) => {
  const mapView = () => page.evaluate(() => localStorage.getItem('roamlet:map-view:v1'));
  await expect.poll(mapView).not.toBeNull();
  const initialZoom = JSON.parse((await mapView())!).zoom;
  await clickMapTool(page, 'Zoom in');
  await expect.poll(async () => JSON.parse((await mapView())!).zoom).toBe(initialZoom + 1);
  const original = await mapView();
  await createRoute(page);
  expect(await mapView()).toBe(original);
  await addPoint(page, '47.28, 11.42');
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  expect(await mapView()).toBe(original);
  await page.getByRole('button', { name: 'Move stop 2 up' }).click();
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  expect(await mapView()).toBe(original);
  await page.getByRole('button', { name: 'Remove stop 2' }).click();
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  expect(await mapView()).toBe(original);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 13, latitude: 49 });
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect.poll(async () => JSON.parse((await mapView())!).center[0]).toBeCloseTo(13);
  await expect(page.locator('.waypoint-list > li')).toHaveCount(2);
});

test('reorder buttons move real stops and recalculate the route without drag grips', async ({
  page,
}) => {
  await createRoute(page);
  await addPoint(page, '47.28, 11.42');
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  const stops = page.locator('.waypoint-list > li');
  await expect(stops).toHaveCount(3);
  await expect(stops.locator('.stop-grip')).toHaveCount(0);
  const firstId = (await stops.first().getAttribute('data-stop-id'))!;
  await page.getByRole('button', { name: 'Move stop 1 down', exact: true }).click();
  await page.getByRole('button', { name: 'Move stop 2 down', exact: true }).click();
  await expect(stops.last()).toHaveAttribute('data-stop-id', firstId);
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Move stop 3 up', exact: true }).click();
  await page.getByRole('button', { name: 'Move stop 2 up', exact: true }).click();
  await expect(stops.first()).toHaveAttribute('data-stop-id', firstId);
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
});

for (const hidden of [false, true]) {
  test(`map overlays do not intersect when resizing with planner hidden: ${hidden}`, async ({
    page,
  }, testInfo) => {
    const sizes =
      testInfo.project.name === 'mobile'
        ? [
            [500, 740],
            [390, 844],
            [320, 740],
          ]
        : [
            [1440, 1000],
            [1100, 740],
            [1025, 740],
            [1024, 740],
            [768, 900],
            [701, 740],
          ];
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (hidden) {
      await page.getByRole('button', { name: 'Hide planner' }).click();
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await page.getByRole('menuitemradio', { name: 'Русский' }).click();
    }
    const selectors = [
      '.planner',
      '.planner-reopen',
      '.map-top-label',
      '.map-hint',
      '.map-style-tabs',
      '.map-issue',
      '.map-extra-controls',
      '.maplibregl-ctrl-attrib',
    ];
    for (const withRoute of [false, true]) {
      if (withRoute) {
        await page.locator('input[type="file"]').setInputFiles({
          name: 'overlays.gpx',
          mimeType: 'application/gpx+xml',
          buffer: Buffer.from(gpx),
        });
      }
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(
            async () => {
              const rectangles: {
                selector: string;
                x: number;
                y: number;
                width: number;
                height: number;
              }[] = [];
              for (const selector of selectors) {
                const element = page.locator(selector);
                if (await element.isVisible()) {
                  const bounds = await element.boundingBox();
                  if (bounds) rectangles.push({ selector, ...bounds });
                }
              }
              const collisions: string[] = [];
              for (let i = 0; i < rectangles.length; i++) {
                const a = rectangles[i];
                for (const b of rectangles.slice(i + 1)) {
                  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
                  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
                  if (overlapX > 1 && overlapY > 1)
                    collisions.push(`${a.selector} / ${b.selector}`);
                }
              }
              return collisions;
            },
            { message: `Overlays at ${width}×${height}, route: ${withRoute}` },
          )
          .toEqual([]);
        if (width > 700) {
          const spacing = await page
            .locator('.map-region')
            .evaluate((element) =>
              Number.parseFloat(getComputedStyle(element).getPropertyValue('--space')),
            );
          await expect
            .poll(async () => {
              const picker = (await page.locator('.map-style-picker').boundingBox())!;
              return Math.round(picker.x + picker.width);
            })
            .toBe(width - spacing);
          const picker = (await page.locator('.map-style-picker').boundingBox())!;
          expect(picker.y).toBeGreaterThan(height / 2);
          if (await page.locator('.planner').isVisible()) {
            const planner = (await page.locator('.planner').boundingBox())!;
            const workspace = (await page.locator('.workspace').boundingBox())!;
            expect(planner.y - workspace.y).toBeCloseTo(spacing, 0);
          }
        } else if (await page.locator('.planner-reopen').isVisible()) {
          await expect
            .poll(async () => {
              const picker = (await page.locator('.map-style-picker').boundingBox())!;
              const reopen = (await page.locator('.planner-reopen').boundingBox())!;
              return picker.y - reopen.y - reopen.height;
            })
            .toBeGreaterThanOrEqual(8);
        }
        await page.screenshot({ path: testInfo.outputPath(`map-style-${width}-${withRoute}.png`) });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
      }
    }
  });
}
