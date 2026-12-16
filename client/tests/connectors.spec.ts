import { chooseSetting } from './headerSettings';
import { test, expect, type Page } from '@playwright/test';
import { clickMapTool } from './mapControls';
const password = 'synthetic-backup-password';
const aiReview = {
  pace: 'Start at an easy pace.',
  breaks: 'Allow more time for breaks.',
  buffer: 'Use the upper estimate as a reference.',
  limitations: 'Current trail conditions are unknown.',
};
async function openConnections(page: Page) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Connections', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Connections', exact: true })).toBeVisible();
}
test.beforeEach(async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem('roamlet-language', 'en'));
  await context.route('**/__fixtures__/map-style.json', (route) =>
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
  await page.route('https://api.github.com/**', (route) => route.abort());
  await context.route('**/api/google-drive?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.goto('/');
  await expect(page.getByTestId('global-map-loader')).toHaveCount(0);
});
test('connector sign-in buttons show their brand marks and open the correct authorization flow', async ({
  page,
}) => {
  for (const connector of ['google-drive', 'google-calendar', 'github']) {
    await page.route(`**/api/${connector}?**`, (route) => {
      const action = new URL(route.request().url()).searchParams.get('action');
      return action === 'start'
        ? route.fulfill({ status: 302, headers: { Location: `/?test-oauth=${connector}` } })
        : route.fulfill({ json: { available: true, connected: false } });
    });
  }
  for (const [name, provider, endpoint] of [
    ['Google Drive', 'Google', 'google-drive'],
    ['Google Calendar', 'Google', 'google-calendar'],
    ['GitHub', 'GitHub', 'github'],
  ]) {
    await openConnections(page);
    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
    await card.getByRole('button', { name: 'Set up connection' }).click();
    const dialog = page.getByRole('dialog', { name: `${name} connection settings` });
    const signIn = dialog.getByRole('button', { name: `Sign in with ${provider}`, exact: true });
    const logo = signIn.locator('img');
    await expect(signIn).toBeEnabled();
    await expect(signIn).toHaveCSS(
      'background-color',
      provider === 'Google' ? 'rgb(255, 255, 255)' : 'rgb(36, 41, 47)',
    );
    await expect(logo).toBeVisible();
    await expect(logo).toHaveCSS('width', '18px');
    await expect(logo).toHaveCSS('height', '18px');
    expect(
      await signIn.evaluate((button: HTMLButtonElement) => {
        const parent = button.parentElement!;
        const style = getComputedStyle(parent);
        const contentWidth =
          parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return Math.abs(button.offsetWidth - contentWidth);
      }),
    ).toBeLessThan(1);
    await expect
      .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await signIn.press('Enter');
    await expect(page).toHaveURL(`/?test-oauth=${endpoint}`);
  }
});

test('time scenarios work offline without an AI connection or changes to the plan', async ({
  page,
  context,
}, testInfo) => {
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12));
  let aiRequests = 0;
  await page.route('**/api/ai-assistant', (route) => {
    aiRequests++;
    return route.abort();
  });
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'time-scenarios.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1"><trk><trkseg><trkpt lat="47" lon="11"/><trkpt lat="47.01" lon="11.01"/></trkseg></trk></gpx>',
    ),
  });
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  const importNotice = page
    .locator('[data-sonner-toast][data-removed="false"]')
    .filter({ hasText: 'GPX imported with its original points' });
  if (await importNotice.isVisible())
    await importNotice.getByRole('button', { name: 'Dismiss notification' }).click();
  const russian = testInfo.project.name === 'mobile';
  if (russian) {
    await chooseSetting(page, 'Русский');
    await chooseSetting(page, /^(Dark|Тёмная)$/);
  }
  await context.setOffline(true);
  const actions = page.getByRole('button', { name: /^(Route actions|Действия с маршрутом)$/ });
  const scenarioName = /^(Compare time scenarios|Сравнить сценарии по времени)$/;
  const open = async () => {
    await actions.click();
    await page.getByRole('menuitem', { name: scenarioName }).click();
  };
  await open();
  const scenarios = page.getByRole('dialog', { name: scenarioName });
  const inputs = scenarios.getByRole('group', {
    name: /^(Alternative plan settings|Настройки другого варианта)$/,
  });
  const pauses = inputs.getByRole('textbox', { name: /^(Pauses \(min\)|Паузы \(мин\))$/ });
  const pace = inputs.getByRole('textbox', {
    name: /^(Walking pace \(min\/km\)|Темп ходьбы \(мин\/км\))$/,
  });
  const [paceBox, pauseBox] = await Promise.all([pace.boundingBox(), pauses.boundingBox()]);
  expect(Math.abs(paceBox!.y - pauseBox!.y)).toBeLessThanOrEqual(1);
  expect(pauseBox!.x).toBeGreaterThan(paceBox!.x + paceBox!.width);
  expect(await inputs.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(pauses).toHaveValue('0');
  await expect(
    scenarios.getByText(/Both plans are identical|Сейчас оба плана одинаковые/),
  ).toBeVisible();
  await pauses.fill('20');
  await expect(
    scenarios.getByText(/Upper estimate: 20 min longer|Верхняя оценка: дольше на 20 мин/),
  ).toBeVisible();
  await expect(
    scenarios.getByRole('button', { name: /Explain comparison with AI|Объяснить сравнение с ИИ/ }),
  ).toHaveCount(0);
  await expect(
    scenarios.getByRole('region', { name: /^(Current plan|Текущий план)$/ }),
  ).toContainText(/0 min|0 мин/);
  const deadlineName = /^(Desired arrival deadline|Прибыть не позднее)$/;
  const deadline = scenarios.getByRole('button', { name: deadlineName });
  await deadline.click();
  const picker = page.getByRole('dialog', { name: deadlineName });
  await picker
    .getByRole('grid')
    .getByRole('button', { name: /December 3rd, 2026|\b3 декабря 2026/ })
    .click();
  await picker.getByLabel(/^(Arrival time|Время прибытия)$/).fill('18:00');
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(deadline).toBeFocused();
  const result = scenarios
    .getByRole('status')
    .filter({ hasText: /Latest departure|Выйти не позднее/ });
  await expect(result).toBeVisible();
  expect(await deadline.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );
  await scenarios.getByRole('button', { name: /^(Close dialog|Закрыть диалог)$/ }).click();
  await expect(actions).toBeFocused();
  await open();
  await expect(pauses).toHaveValue('0');
  await expect(deadline).toHaveText(/Choose a date and time|Выберите дату и время/);
  await expect(result).toHaveCount(0);
  expect(aiRequests).toBe(0);
});

test('comparison chat keeps the map visible and closes before the comparison', async ({
  page,
}, testInfo) => {
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/github?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/ai-assistant', async (route) => {
    const { action } = route.request().postDataJSON();
    await route.fulfill({
      json: action === 'check' ? { connected: true } : { rememberAvailable: false },
    });
  });
  await openConnections(page);
  await page
    .getByRole('list', { name: 'Planning assistant' })
    .getByRole('button', { name: 'Set up connection' })
    .click();
  const setup = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  await setup.getByLabel('API key', { exact: true }).fill('synthetic-openai-key');
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(setup).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to map' }).click();
  const chatButtonStyle = async (element: HTMLElement) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    const { backgroundColor, borderColor, borderRadius, borderStyle, color, fontWeight, height } =
      getComputedStyle(element);
    return { backgroundColor, borderColor, borderRadius, borderStyle, color, fontWeight, height };
  };
  const plannerTrigger = page.getByRole('button', { name: 'Route chat', exact: true });
  await page.mouse.move(0, 0);
  const closedStyle = await plannerTrigger.evaluate(chatButtonStyle);
  await plannerTrigger.click();
  await expect(plannerTrigger).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.move(0, 0);
  const openStyle = await plannerTrigger.evaluate(chatButtonStyle);
  await plannerTrigger.click();
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'comparison.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1"><trk><name>Saved loop</name><trkseg><trkpt lat="47" lon="11"/><trkpt lat="47.01" lon="11.01"/></trkseg></trk></gpx>',
    ),
  });
  await page.getByRole('button', { name: 'Save route', exact: true }).click();
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save to library', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'My routes', exact: true }).click();
  await page.getByRole('button', { name: 'More actions for Saved loop', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Duplicate Saved loop', exact: true }).click();
  const checks = page.getByRole('checkbox', { name: /^Select .* for comparison$/ });
  await checks.nth(0).check();
  await checks.nth(1).check();
  await page.getByRole('button', { name: 'Compare routes', exact: true }).click();
  const comparison = page.getByRole('dialog', { name: 'Compare saved routes' });
  const trigger = comparison.getByRole('button', { name: 'Comparison chat', exact: true });
  await page.mouse.move(0, 0);
  await expect.poll(() => trigger.evaluate(chatButtonStyle)).toEqual(closedStyle);
  await trigger.click();
  await page.mouse.move(0, 0);
  await expect.poll(() => trigger.evaluate(chatButtonStyle)).toEqual(openStyle);
  const chat = comparison.getByRole('complementary', { name: 'Comparison chat' });
  const map = comparison.locator('.comparison-map');
  await expect(chat.getByRole('heading', { name: 'Comparison chat', exact: true })).toBeFocused();
  await expect(chat.getByRole('textbox', { name: 'Your question' })).toBeInViewport();
  await expect(map).toBeInViewport();
  const mapBox = (await map.boundingBox())!;
  const chatBox = (await chat.boundingBox())!;
  if (testInfo.project.use.isMobile)
    expect(mapBox.y + mapBox.height).toBeLessThanOrEqual(chatBox.y + 1);
  else expect(mapBox.x + mapBox.width).toBeLessThanOrEqual(chatBox.x + 1);
  await page.keyboard.press('Escape');
  await expect(chat).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(comparison).toBeVisible();
});

test('route chat leaves the map available and retains messages when collapsed', async ({
  page,
}, testInfo) => {
  const requests: unknown[] = [];
  const longAnswer = `**Allow a buffer** for breaks. ${'Check the time estimate before leaving. '.repeat(20)}${'x'.repeat(72)}`;
  let releaseReply = () => {};
  const deferredReply = new Promise<void>((resolve) => {
    releaseReply = resolve;
  });
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/github?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/ai-assistant', async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === 'capabilities') {
      await route.fulfill({ json: { rememberAvailable: false } });
    } else if (data.action === 'check') {
      await route.fulfill({ json: { connected: true } });
    } else {
      requests.push(data);
      const turn = requests.length;
      if (turn === 3) await deferredReply;
      await route.fulfill({
        json: {
          answer: { text: turn === 3 ? 'Bring water for the ride.' : longAnswer, target: null },
        },
      });
    }
  });
  const trigger = page.getByRole('button', { name: 'Route chat', exact: true });
  await expect(trigger).toHaveCount(0);
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'chat-route.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1"><trk><trkseg><trkpt lat="47" lon="11"/><trkpt lat="47.01" lon="11.01"/></trkseg></trk></gpx>',
    ),
  });
  const importedToast = page
    .locator('[data-sonner-toast][data-removed="false"]')
    .filter({ hasText: 'GPX imported with its original points' });
  await importedToast.getByRole('button', { name: 'Dismiss notification' }).click();
  await openConnections(page);
  await page
    .getByRole('list', { name: 'Planning assistant' })
    .getByRole('button', { name: 'Set up connection' })
    .click();
  const setup = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  await setup.getByLabel('API key', { exact: true }).fill('synthetic-openai-key');
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(setup).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to map' }).click();
  const sheetHeaderMetrics = (element: Element) => ({
    height: element.getBoundingClientRect().height,
    handleWidth: getComputedStyle(element, '::before').width,
  });
  const plannerHeader = testInfo.project.use.isMobile
    ? await page.locator('#route-planner .mobile-sheet-header').evaluate(sheetHeaderMetrics)
    : null;
  let releaseChatModule = () => {};
  const deferredChatModule = new Promise<void>((resolve) => {
    releaseChatModule = resolve;
  });
  await page.route(/\/AiRouteChat\.tsx(?:\?|$)/, async (route) => {
    await deferredChatModule;
    await route.continue();
  });
  await trigger.click();
  const skeleton = page.getByRole('status').filter({ hasText: 'Loading route chat…' });
  let skeletonBox;
  try {
    await expect(skeleton).toBeInViewport();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(skeleton.locator('[data-slot="skeleton"]').first()).toHaveCSS(
      'animation-name',
      'none',
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    skeletonBox = await skeleton.boundingBox();
  } finally {
    releaseChatModule();
  }
  const chat = page.getByRole('complementary', { name: 'Route chat' });
  const map = page.getByRole('region', { name: 'Interactive route map' });
  const resizeHandle = page.getByRole('separator', { name: 'Resize route chat' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(chat.getByRole('heading', { name: 'Route chat', exact: true })).toBeFocused();
  const enterHint = chat.locator('kbd[data-slot="kbd"]').filter({ hasText: 'Enter' });
  if (testInfo.project.use.isMobile) await expect(enterHint).toBeHidden();
  else await expect(enterHint).toBeVisible();
  const header = chat.locator('.route-chat-header');
  await expect(
    header.getByText('GPT-6 Luna', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  const pinned = header.getByRole('button', { name: 'Pinned conditions' });
  const pinLabel = pinned.getByText('Conditions', { exact: true });
  await expect(pinLabel).toBeVisible();
  await expect(pinned.locator('+ button')).toHaveAccessibleName('Clear chat');
  const actions = [
    pinned,
    header.getByRole('button', { name: 'Clear chat' }),
    testInfo.project.use.isMobile
      ? header.getByRole('button', { name: 'Expand route chat' })
      : header.getByRole('button', { name: 'Collapse route chat' }),
  ];
  const actionCenters = await Promise.all(
    actions.map(async (action) => {
      const buttonBox = await action.boundingBox();
      const iconBox = await action.locator('svg').boundingBox();
      if (!buttonBox || !iconBox) throw new Error('Chat header action and icon must be visible');
      expect(iconBox.width).toBe(18);
      expect(iconBox.height).toBe(18);
      if (action === pinned) {
        const labelBox = await pinLabel.boundingBox();
        if (!labelBox) throw new Error('Pinned conditions label must be visible');
        expect(iconBox.x + iconBox.width).toBeLessThan(labelBox.x);
        expect((iconBox.x + labelBox.x + labelBox.width) / 2).toBeCloseTo(
          buttonBox.x + buttonBox.width / 2,
        );
      } else {
        expect(iconBox.x + iconBox.width / 2).toBeCloseTo(buttonBox.x + buttonBox.width / 2);
      }
      expect(iconBox.y + iconBox.height / 2).toBeCloseTo(buttonBox.y + buttonBox.height / 2);
      return iconBox.y + iconBox.height / 2;
    }),
  );
  for (const center of actionCenters) expect(center).toBeCloseTo(actionCenters[0]);
  await pinned.click();
  await page
    .getByRole('dialog', { name: 'Pinned conditions' })
    .getByRole('button', { name: 'Done' })
    .click();
  await expect(pinned).toBeFocused();
  await expect(map).toBeInViewport();
  const mapBox = await map.boundingBox();
  const chatBox = await chat.boundingBox();
  if (!mapBox || !chatBox) throw new Error('Map and chat should both have layout boxes');
  await expect(skeleton).toHaveCount(0);
  expect(skeletonBox).toEqual(chatBox);
  if (testInfo.project.use.isMobile) {
    await expect(resizeHandle).toBeHidden();
    expect(mapBox.y + mapBox.height).toBeLessThanOrEqual(chatBox.y + 1);
    expect(await header.evaluate(sheetHeaderMetrics)).toEqual(plannerHeader);
    await expect(header.getByRole('button', { name: 'Collapse route chat' })).toContainText(
      'Route chat',
    );
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('Mobile chat requires a viewport size');
    await page.setViewportSize({ ...viewport, width: 360 });
    await expect(pinLabel).toBeHidden();
    await expect(pinned).toBeInViewport();
    await page.setViewportSize(viewport);
    await expect(pinLabel).toBeVisible();
    await chat.getByRole('button', { name: 'Expand route chat' }).click();
    await expect(map).toBeInViewport();
    await chat.getByRole('button', { name: 'Restore route chat view' }).click();
  } else {
    const workspace = await page.locator('.workspace').boundingBox();
    if (!workspace) throw new Error('Expected a workspace layout box');
    expect(mapBox.x + mapBox.width).toBeCloseTo(chatBox.x, 0);
    expect(chatBox.y).toBeCloseTo(workspace.y, 0);
    expect(chatBox.y + chatBox.height).toBeCloseTo(workspace.y + workspace.height, 0);
    expect(chatBox.x + chatBox.width).toBeCloseTo(workspace.x + workspace.width, 0);

    const expectExtraWidth = async (extraWidth: number) => {
      await expect
        .poll(async () => (await chat.boundingBox())?.width)
        .toBeCloseTo(chatBox.width + extraWidth, 0);
      const resizedMap = await map.boundingBox();
      if (!resizedMap) throw new Error('Expected the map to remain laid out while resizing');
      expect(resizedMap.x + resizedMap.width).toBeCloseTo(chatBox.x - extraWidth, 0);
    };

    const handleBox = await resizeHandle.boundingBox();
    if (!handleBox) throw new Error('Expected a desktop chat resize handle');
    const x = handleBox.x + handleBox.width / 2;
    const y = handleBox.y + handleBox.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 80, y, { steps: 4 });
    await expectExtraWidth(80);
    await page.mouse.move(x - 200, y);
    await expectExtraWidth(120);
    await page.mouse.up();
    await page.mouse.move(x, y);
    await expectExtraWidth(120);
    await expect(resizeHandle).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expectExtraWidth(100);
    await page.keyboard.press('Home');
    await expectExtraWidth(0);
    await page.keyboard.press('ArrowRight');
    await expectExtraWidth(0);
  }
  expect(requests).toHaveLength(0);
  const suggestion = chat.getByRole('button', { name: 'How much extra time should I allow?' });
  await expect(
    chat.getByRole('button', { name: 'Where is the largest sustained climb?' }),
  ).toHaveCount(0);
  const contextCard = await chat.locator('.route-chat-context').boundingBox();
  const composer = await chat.locator('.route-chat-composer').boundingBox();
  const starter = await suggestion.boundingBox();
  if (!contextCard || !composer || !starter)
    throw new Error('Expected all chat sections to be laid out');
  expect(contextCard.y).toBeGreaterThan(starter.y + starter.height);
  expect(contextCard.y + contextCard.height).toBeLessThanOrEqual(composer.y);
  for (const section of [composer, starter]) {
    expect(section.x).toBeCloseTo(contextCard.x, 0);
    expect(section.x + section.width).toBeCloseTo(contextCard.x + contextCard.width, 0);
  }
  const routeContext = chat.locator('.route-chat-context summary');
  await expect(routeContext).toContainText(/\d.*km/);
  await routeContext.press('Enter');
  await expect(chat.getByText('This summary is included with each message.')).toBeVisible();
  await expect(chat.getByText('Estimated moving time', { exact: true })).toBeVisible();
  await routeContext.press('Enter');
  await expect(chat.getByText('This summary is included with each message.')).toBeHidden();
  expect(requests).toHaveLength(0);
  const question = chat.getByRole('textbox', { name: 'Your question' });
  const send = chat.getByRole('button', { name: 'Send to OpenAI' });
  const questionBox = await question.boundingBox();
  const sendBox = await send.boundingBox();
  if (!questionBox || !sendBox) throw new Error('Composer controls should both have layout boxes');
  expect(sendBox.height).toBeGreaterThanOrEqual(44);
  expect(sendBox.y + sendBox.height / 2).toBeCloseTo(questionBox.y + questionBox.height / 2, 0);
  expect(sendBox.x).toBeGreaterThanOrEqual(questionBox.x + questionBox.width);
  const textInset = await question.evaluate((input) =>
    parseFloat(getComputedStyle(input).paddingLeft),
  );
  const buttonInset = composer.x + composer.width - sendBox.x - sendBox.width;
  expect(buttonInset).toBeCloseTo(questionBox.x + textInset - composer.x, 0);
  expect(sendBox.y - composer.y).toBeCloseTo(buttonInset, 0);
  expect(composer.y + composer.height - sendBox.y - sendBox.height).toBeCloseTo(buttonInset, 0);
  const lineBox = await question.evaluate((input) => {
    const { lineHeight, paddingTop, paddingBottom } = getComputedStyle(input);
    return parseFloat(lineHeight) + parseFloat(paddingTop) + parseFloat(paddingBottom);
  });
  expect(lineBox).toBeCloseTo(questionBox.height, 0);
  await question.fill('First line\nSecond line\nThird line');
  const multilineBox = await question.boundingBox();
  const multilineSend = await send.boundingBox();
  if (!multilineBox || !multilineSend) throw new Error('Expected multiline composer controls');
  expect(multilineBox.height).toBeGreaterThan(questionBox.height);
  expect(multilineSend.y + multilineSend.height / 2).toBeCloseTo(
    multilineBox.y + multilineBox.height / 2,
    0,
  );
  await question.clear();
  await suggestion.click();
  await expect(chat.getByRole('log')).toContainText('Allow a buffer for breaks.');
  await expect(chat.locator('.route-chat-answer strong').first()).toHaveText('Allow a buffer');
  await expect(question).toHaveValue('');
  const reply = await chat.locator('.route-chat-reply').boundingBox();
  const sentBubble = await chat.locator('.route-chat-question').boundingBox();
  if (!reply || !sentBubble) throw new Error('Expected both message bubbles to be laid out');
  expect(reply.x).toBeCloseTo(contextCard.x, 0);
  expect(reply.x + reply.width).toBeLessThanOrEqual(contextCard.x + contextCard.width + 1);
  expect(sentBubble.x + sentBubble.width).toBeCloseTo(contextCard.x + contextCard.width, 0);
  await question.fill('What else?');
  await question.press('Enter');
  await expect(chat.locator('.route-chat-answer')).toHaveCount(2);
  await expect(chat.locator('.route-chat-answer strong').first()).toHaveText('Allow a buffer');
  await expect(question).toBeFocused();
  await question.fill('What should I bring?');
  await question.press('Enter');
  await expect(chat.getByText('AI is replying…')).toBeVisible();
  await expect(question).toHaveValue('');
  await expect(chat.getByText('What should I bring?', { exact: false })).toBeVisible();
  const dot = chat.locator('.route-chat-dots i').first();
  await expect(dot).toHaveCSS('animation-name', 'route-chat-pulse');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(dot).toHaveCSS('animation-name', 'none');
  const thread = chat.getByRole('region', { name: 'Route chat messages' });
  await thread.evaluate((element) => {
    element.scrollTop = 0;
  });
  const latest = chat.getByRole('button', { name: 'Go to latest message' });
  await expect(latest).toBeVisible();
  releaseReply();
  await expect(chat.getByRole('log')).toContainText('Bring water for the ride.');
  await expect.poll(() => thread.evaluate((element) => element.scrollTop)).toBe(0);
  await latest.click();
  await expect(latest).toHaveCount(0);
  await expect(thread).toBeFocused();
  await expect(chat.getByText('Bring water for the ride.')).toBeInViewport();
  await chat.getByRole('button', { name: 'Collapse route chat' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(chat.getByRole('log')).toContainText('Allow a buffer for breaks.');
  await chat.getByRole('button', { name: 'Clear chat' }).click();
  await page
    .getByRole('dialog', { name: 'Clear chat?' })
    .getByRole('button', { name: 'Clear chat' })
    .click();
  await expect(chat.getByRole('log')).toBeEmpty();
  await expect(map).toBeInViewport();
  await chooseSetting(page, 'Dark');
  await chooseSetting(page, 'Welcome to Vice City', 'button');
  await chooseSetting(page, 'Русский');
  const russianChat = page.getByRole('complementary', { name: 'Чат о маршруте' });
  const privacy = russianChat.getByText('Приватность', { exact: true });
  const disclosure = russianChat.locator('.route-chat-privacy small');
  const privacyWarning = russianChat
    .locator('.route-chat-meta')
    .getByText('Не вводите личные данные.');
  const shortcut = russianChat.locator('kbd').filter({ hasText: 'Enter' });
  await expect(privacy).toBeVisible();
  await expect(disclosure).toBeHidden();
  await expect(privacyWarning).toBeHidden();
  if (testInfo.project.use.isMobile) {
    await expect(shortcut).toBeHidden();
  } else {
    const label = await privacy.boundingBox();
    const key = await shortcut.boundingBox();
    if (!label || !key)
      throw new Error('Expected the privacy label and keyboard hint in the footer');
    expect(label.x + label.width).toBeLessThan(key.x);
    expect(label.y + label.height / 2).toBeCloseTo(key.y + key.height / 2, 0);
  }
  await privacy.click();
  await expect(disclosure).toBeVisible();
  await expect(disclosure).toContainText('OpenAI');
  await expect(disclosure).toContainText('до двух предыдущих вопросов с ответами');
  await expect(disclosure).toContainText('Не вводите личные данные.');
  await expect(shortcut).toBeHidden();
  expect(requests).toHaveLength(3);
});

test('route chat keeps the planner accessible in a narrow desktop window', async ({ page }) => {
  await page.setViewportSize({ width: 825, height: 780 });
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/github?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/ai-assistant', (route) =>
    route.fulfill({
      json:
        route.request().postDataJSON().action === 'check'
          ? { connected: true }
          : { rememberAvailable: false },
    }),
  );
  await openConnections(page);
  await page
    .getByRole('list', { name: 'Planning assistant' })
    .getByRole('button', { name: 'Set up connection' })
    .click();
  const setup = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  await setup.getByLabel('API key', { exact: true }).fill('synthetic-openai-key');
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(setup).toBeHidden();
  await page.getByRole('button', { name: 'Back to map' }).click();

  const trigger = page.getByRole('button', { name: 'Route chat', exact: true });
  await trigger.click();
  const chat = page.getByRole('complementary', { name: 'Route chat' });
  const planner = page.getByRole('complementary', { name: 'Route planner' });
  const map = page.getByRole('region', { name: 'Interactive route map' });
  const routeActions = planner.getByRole('button', { name: 'Route actions' });

  for (const width of [825, 701, 1060]) {
    await page.setViewportSize({ width, height: 670 });
    await expect(planner).toBeVisible();
    await expect(routeActions).toBeInViewport();
    await expect(chat.getByRole('textbox', { name: 'Your question' })).toBeInViewport();
    const [mapBox, plannerBox, chatBox] = await Promise.all([
      map.boundingBox(),
      planner.boundingBox(),
      chat.boundingBox(),
    ]);
    if (!mapBox || !plannerBox || !chatBox) throw new Error('Expected all three surfaces');
    expect(mapBox.x + mapBox.width).toBeLessThanOrEqual(plannerBox.x + 1);
    expect(chatBox.y + chatBox.height).toBeLessThanOrEqual(plannerBox.y + 1);
  }

  const hint = map.locator('.map-hint');
  const mapStyle = map.getByRole('radiogroup', { name: 'Map style' });
  await expect(hint).toBeInViewport();
  await expect(mapStyle).toBeInViewport();
  const [hintBox, styleBox] = await Promise.all([hint.boundingBox(), mapStyle.boundingBox()]);
  if (!hintBox || !styleBox) throw new Error('Expected visible map hint and style controls');
  expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(styleBox.x);

  await page.setViewportSize({ width: 1101, height: 670 });
  const resizeHandle = page.getByRole('separator', { name: 'Resize route chat' });
  await resizeHandle.press('End');
  await expect(resizeHandle).toHaveAttribute('aria-valuenow', '120');
  await expect(chat.getByRole('textbox', { name: 'Your question' })).toBeInViewport({ ratio: 1 });
  await expect(routeActions).toBeInViewport({ ratio: 1 });
  await expect(mapStyle).toBeInViewport({ ratio: 1 });
  await expect(hint).toBeHidden();

  await page.setViewportSize({ width: 1440, height: 670 });
  await expect(hint).toBeInViewport();
  await resizeHandle.press('Home');
  await page.setViewportSize({ width: 1060, height: 670 });

  await planner.getByRole('button', { name: 'Hide planner' }).click();
  await expect(planner).toBeHidden();
  await page.getByRole('button', { name: 'Show planner' }).click();
  await expect(routeActions).toBeInViewport();
  await expect(chat).toBeVisible();
  await routeActions.click();
  await expect(page.getByRole('menuitem', { name: 'Import GPX' })).toBeVisible();
});

test('route chat builds and reverses a draft only after approval', async ({ page }, testInfo) => {
  let chatRequests = 0;
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/github?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/ai-assistant', async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === 'capabilities')
      return route.fulfill({ json: { rememberAvailable: false } });
    if (data.action === 'check') return route.fulfill({ json: { connected: true } });
    if (++chatRequests === 2) {
      expect(data).toMatchObject({ action: 'chat', pointCount: 2 });
      return route.fulfill({
        json: { answer: { text: 'This reply has no suggested stops.', target: null } },
      });
    }
    expect(data).toMatchObject({ action: 'chat', summary: null, pointCount: 0 });
    return route.fulfill({
      json: { answer: { text: 'Here are the proposed stops.', target: null, plan: ['C1', 'C2'] } },
    });
  });
  await openConnections(page);
  await page
    .getByRole('list', { name: 'Planning assistant' })
    .getByRole('button', { name: 'Set up connection' })
    .click();
  const setup = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  await setup.getByLabel('API key', { exact: true }).fill('synthetic-openai-key');
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(setup).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to map' }).click();
  await clickMapTool(page, 'Manual drawing');
  await page.getByRole('button', { name: 'Route chat', exact: true }).click();
  const chat = page.getByRole('complementary', { name: 'Route chat' });
  const input = chat.getByRole('textbox', { name: 'Your question' });
  const pins = page.locator('.waypoint-marker');
  await input.fill('Build a route from 52.5200, 13.4050 to 52.5300, 13.4100.');
  await input.press('Enter');
  await expect(
    chat.getByRole('region', { name: 'Proposed stops' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(pins).toHaveCount(0);
  if (testInfo.project.use.isMobile) {
    await chat.getByRole('button', { name: 'Expand route chat' }).click();
    await expect(chat.getByRole('button', { name: 'Restore route chat view' })).toBeVisible();
  }
  const preview = chat.getByRole('button', { name: 'Preview stops on map' });
  await preview.press('Enter');
  const review = chat.getByRole('region', { name: 'Review route changes' });
  const dismiss = review.getByRole('button', { name: 'Dismiss preview' });
  const apply = review.getByRole('button', { name: 'Apply stops' });
  await expect(review.getByRole('heading')).toBeFocused();
  await expect(review.getByText('Stops: 0 → 2')).toBeVisible();
  await expect(apply).toBeInViewport();
  const reviewBox = await review.boundingBox();
  const inputBox = await input.boundingBox();
  if (!reviewBox || !inputBox) throw new Error('Expected the review panel and composer');
  expect(reviewBox.y + reviewBox.height).toBeLessThanOrEqual(inputBox.y);
  if (testInfo.project.use.isMobile) {
    await expect(chat.getByRole('button', { name: 'Expand route chat' })).toBeVisible();
  }
  await expect(pins).toHaveCount(0);
  await dismiss.press('Enter');
  await expect(chat.getByRole('region', { name: 'Route chat messages' })).toBeFocused();
  await expect(chat.getByRole('button', { name: 'Apply stops' })).toHaveCount(0);
  await preview.press('Enter');
  await apply.click();
  await expect(pins).toHaveCount(2);
  await expect(chat.getByText('Route changed', { exact: true })).toBeVisible();
  await expect(input).toHaveCount(0);
  await chat.getByRole('button', { name: 'Continue with updated route' }).click();
  await expect(input).toBeFocused();
  const earlierContext = chat.getByText('Earlier route context');
  const copy = chat.getByRole('button', { name: 'Copy answer' });
  await expect(earlierContext).toBeVisible();
  const labelBox = await earlierContext.boundingBox();
  const copyBox = await copy.boundingBox();
  if (!labelBox || !copyBox) throw new Error('Expected the previous reply label and copy button');
  expect(labelBox.x).toBeGreaterThanOrEqual(copyBox.x + copyBox.width);
  expect(labelBox.y + labelBox.height / 2).toBeCloseTo(copyBox.y + copyBox.height / 2, 0);
  await expect(preview).toHaveCount(0);
  await input.fill('Can we change the route?');
  await input.press('Enter');
  await expect(chat.getByText('This reply has no suggested stops.')).toBeVisible();
  const reverse = chat.getByRole('button', { name: 'Reverse stop order' });
  await expect(reverse).toHaveCount(0);
  await chat.getByRole('button', { name: 'Clear chat' }).click();
  await page
    .getByRole('dialog', { name: 'Clear chat?' })
    .getByRole('button', { name: 'Clear chat' })
    .click();
  const originalStart = await pins.first().getAttribute('data-waypoint-id');
  const originalFinish = await pins.last().getAttribute('data-waypoint-id');
  if (!originalStart || !originalFinish) throw new Error('Expected the draft markers');
  await reverse.click();
  const reversed = chat.getByRole('region', { name: 'Reversed stop order' });
  await expect(reversed.getByRole('listitem').first()).toContainText('52.53000, 13.41000');
  await expect(pins.first()).toHaveAttribute('data-waypoint-id', originalStart);
  await expect(review.getByText('Proposed stop order differs')).toBeVisible();
  await apply.click();
  await expect(pins.first()).toHaveAttribute('data-waypoint-id', originalFinish);
  expect(chatRequests).toBe(2);
  await chat.getByRole('button', { name: 'Collapse route chat' }).click();
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
});

test('DeepSeek route chat resolves named places before automatically routing approved stops', async ({
  page,
}) => {
  const places = [
    [
      { label: 'North Park, west', coordinate: [11.4, 47.26] },
      { label: 'North Park, east', coordinate: [11.41, 47.26] },
    ],
    [{ label: 'City Museum', coordinate: [11.42, 47.27] }],
    [{ label: 'River Bridge', coordinate: [11.43, 47.28] }],
  ];
  let placeRequests = 0;
  let directions = 0;
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/github?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/ai-assistant', async (route) => {
    const body = route.request().postDataJSON();
    switch (body.action) {
      case 'capabilities':
        return route.fulfill({ json: { rememberAvailable: false } });
      case 'check':
        expect(body).toMatchObject({ provider: 'deepseek', model: 'deepseek-flash' });
        expect(route.request().headers().authorization).toBe('Bearer synthetic-deepseek-key');
        return route.fulfill({ json: { connected: true } });
      case 'find-places':
        placeRequests++;
        expect(body).toMatchObject({
          names: ['North Park, Innsbruck', 'City Museum, Innsbruck', 'River Bridge, Innsbruck'],
        });
        return route.fulfill({ json: { results: places } });
      default:
        return route.fulfill({
          json: {
            answer: {
              text: 'Choose a match for each destination.',
              target: null,
              plan: ['L1', 'L2', 'L3'],
              placeQueries: [
                { name: 'North Park', city: 'Innsbruck' },
                { name: 'City Museum', city: 'Innsbruck' },
                { name: 'River Bridge', city: 'Innsbruck' },
              ],
            },
          },
        });
    }
  });
  await page.route('**/api/route', (route) => {
    directions++;
    expect(route.request().postDataJSON()).toMatchObject({
      coordinates: [
        [11.41, 47.26],
        [11.42, 47.27],
        [11.43, 47.28],
      ],
    });
    return route.fulfill({
      json: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { summary: { distance: 1600, duration: 500 } },
            geometry: {
              type: 'LineString',
              coordinates: [
                [11.41, 47.26, 600],
                [11.415, 47.265, 620],
                [11.42, 47.27, 618],
                [11.43, 47.28, 625],
              ],
            },
          },
        ],
      },
    });
  });
  await openConnections(page);
  await page
    .getByRole('list', { name: 'Planning assistant' })
    .getByRole('button', { name: 'Set up connection' })
    .click();
  const setup = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  await setup.getByLabel('API key', { exact: true }).fill('discard-on-provider-change');
  await setup.getByText('DeepSeek', { exact: true }).click();
  await expect(setup.getByRole('radio', { name: 'DeepSeek' })).toBeChecked();
  await expect(setup.getByLabel('API key', { exact: true })).toHaveValue('');
  await setup.getByLabel('API key', { exact: true }).fill('synthetic-deepseek-key');
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(setup).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to map' }).click();
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  const connections = page.getByRole('menuitem', { name: 'Connections', exact: true });
  await expect(connections).toHaveAccessibleDescription('Active connections: 1');
  const badge = await connections.locator('[data-slot="badge"]').boundingBox();
  const label = await connections.getByText('Connections', { exact: true }).boundingBox();
  if (!badge || !label) throw new Error('Expected the connection count and menu label');
  expect(badge.x).toBeGreaterThan(label.x + label.width);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Route chat', exact: true }).click();
  const chat = page.getByRole('complementary', { name: 'Route chat' });
  const input = chat.getByRole('textbox', { name: 'Your question' });
  await input.fill('Build a route from North Park via City Museum to River Bridge in Innsbruck.');
  await input.press('Enter');
  const picker = chat.getByRole('region', { name: 'Places to find' });
  await expect(picker.getByText('North Park, Innsbruck')).toBeVisible();
  const pickerBox = await picker.boundingBox();
  const inputBox = await input.boundingBox();
  if (!pickerBox || !inputBox) throw new Error('Expected place selection and the message field');
  expect(pickerBox.y + pickerBox.height).toBeLessThanOrEqual(inputBox.y);
  expect(placeRequests).toBe(0);
  await picker.getByRole('button', { name: 'Find places' }).click();
  const preview = picker.getByRole('button', { name: 'Preview stops on map' });
  await expect(preview).toBeDisabled();
  await picker.getByText('Places selected: 0 of 3').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const bridge = picker.getByLabel('River Bridge, Innsbruck');
  await expect(bridge).toBeFocused();
  await expect(bridge).toHaveCSS('outline-offset', '-3px');
  const selectBox = await bridge.boundingBox();
  const arrowBox = await picker.locator('.route-chat-place-select > svg').last().boundingBox();
  if (!selectBox || !arrowBox) throw new Error('Expected the dropdown and its arrow');
  expect(selectBox.x + selectBox.width - arrowBox.x - arrowBox.width).toBeCloseTo(12, 0);
  expect(selectBox.y + selectBox.height / 2).toBeCloseTo(arrowBox.y + arrowBox.height / 2, 0);
  const placeLayout = await picker.locator('.route-chat-place-results').evaluate((list) => {
    const [first, second, last] = [...list.querySelectorAll('select')].map((select) =>
      select.getBoundingClientRect(),
    );
    const pane = list.getBoundingClientRect();
    return {
      leftInset: last.left - pane.left,
      rightInset: pane.right - last.right,
      verticalGap: second.top - first.bottom,
      lastFullyVisible: last.top >= pane.top - 1 && last.bottom <= pane.bottom + 1,
    };
  });
  expect(placeLayout.leftInset).toBeGreaterThanOrEqual(8);
  expect(placeLayout.rightInset).toBeGreaterThanOrEqual(8);
  expect(placeLayout.verticalGap).toBeGreaterThan(12);
  expect(placeLayout.lastFullyVisible).toBe(true);
  await picker.getByLabel('North Park, Innsbruck').selectOption({ label: 'North Park, east' });
  await picker.getByLabel('City Museum, Innsbruck').selectOption({ label: 'City Museum' });
  await bridge.selectOption({ label: 'River Bridge' });
  await expect(picker.getByText('Places selected: 3 of 3')).toBeVisible();
  await picker.getByRole('button', { name: 'Hide place selection' }).click();
  await expect(picker).toHaveCount(0);
  await chat.getByRole('button', { name: 'Review named stops' }).click();
  await expect(picker.getByRole('heading')).toBeFocused();
  await preview.click();
  const review = chat.getByRole('region', { name: 'Review route changes' });
  await expect(review.getByText('Added stops: 3')).toBeVisible();
  await expect(picker).toHaveCount(0);
  await review.getByRole('button', { name: 'Dismiss preview' }).click();
  await expect(picker.getByLabel('North Park, Innsbruck')).toHaveValue('1');
  await expect(preview).toBeEnabled();
  await preview.click();
  expect(directions).toBe(0);
  await review.getByRole('button', { name: 'Apply stops' }).click();
  await expect.poll(() => directions).toBe(1);
  expect(placeRequests).toBe(1);
  await chat.getByRole('button', { name: 'Collapse route chat' }).click();
  await page.getByRole('button', { name: 'Save route', exact: true }).click();
  await page.getByRole('textbox', { name: 'Route name' }).fill('Named places route');
  await page.getByRole('button', { name: 'Save to library', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Save route' })).toHaveCount(0);
  await menu.click();
  const library = page.getByRole('menuitem', { name: 'My routes', exact: true });
  await expect(library).toHaveAccessibleDescription('Saved routes: 1');
  await expect(connections).toHaveAccessibleDescription('Active connections: 1');
  const routeBadge = await library.locator('[data-slot="badge"]').boundingBox();
  const connectionBadge = await connections.locator('[data-slot="badge"]').boundingBox();
  if (!routeBadge || !connectionBadge) throw new Error('Expected both menu counts');
  expect(routeBadge.x + routeBadge.width).toBeCloseTo(connectionBadge.x + connectionBadge.width, 0);
});

test('AI provider marks fit evenly in the selector', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile';
  if (mobile) await page.setViewportSize({ width: 320, height: 740 });
  await page.route(/\/api\/(google-calendar|google-drive|github)\?/, (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await chooseSetting(page, mobile ? 'Dark' : 'Light');
  await page.route('**/api/ai-assistant', (route) =>
    route.fulfill({ json: { rememberAvailable: false } }),
  );
  await openConnections(page);
  await page
    .getByRole('list', { name: 'Planning assistant', exact: true })
    .getByRole('button', { name: 'Set up connection' })
    .click();
  const setup = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  for (const provider of ['OpenAI', 'OpenRouter', 'DeepSeek']) {
    const radio = setup.getByRole('radio', { name: provider, exact: true });
    const mark = radio.locator('+ span .connector-provider-mark');
    const icon = mark.locator('img:visible');
    await expect(mark).toHaveCSS('width', '20px');
    await expect(mark).toHaveCSS('height', '20px');
    await expect(icon).toBeVisible();
    await expect
      .poll(() => icon.evaluate((element: HTMLImageElement) => element.naturalWidth))
      .toBeGreaterThan(0);
    const snapshot = await mark.screenshot({ animations: 'disabled', scale: 'css' });
    const visibleWidth = await page.evaluate(async (png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      const { naturalWidth: width, naturalHeight: height } = image;
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      const lightness = (offset: number) =>
        0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2];
      const background = lightness(0);
      const columns = new Set<number>();
      for (let offset = 0; offset < data.length; offset += 4) {
        if (Math.abs(lightness(offset) - background) >= 100) {
          columns.add((offset / 4) % width);
        }
      }
      return columns.size;
    }, snapshot.toString('base64'));
    expect(
      visibleWidth,
      `${provider} mark should cover at least 17 contrasting columns`,
    ).toBeGreaterThanOrEqual(17);
  }
  await expect(setup.getByRole('group', { name: 'AI provider' })).toBeInViewport();
  await setup.screenshot({ path: testInfo.outputPath('ai-provider-marks.png') });
});

test('AI review is opt-in and sends only the previewed route summary', async ({
  page,
  context,
}, testInfo) => {
  const requests: unknown[] = [];
  let acceptedKey = false;
  let rejectReview = true;
  let capabilityChecks = 0;
  const activeToast = page.locator('[data-sonner-toast][data-removed="false"]');
  const errorToast = activeToast.and(page.locator('[data-type="error"]'));
  const warningToast = activeToast.and(page.locator('[data-type="warning"]'));
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/github?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/ai-assistant', async (route) => {
    const request = route.request();
    const data = request.postDataJSON();
    if (data.action === 'capabilities') {
      capabilityChecks++;
      expect(request.headers().authorization).toBeUndefined();
      await route.fulfill({ json: { rememberAvailable: false } });
      return;
    }
    expect(request.headers().authorization).toBe(`Bearer synthetic-${data.provider}-key`);
    requests.push(data);
    if (!acceptedKey) await route.fulfill({ status: 401, json: { error: { code: 'auth' } } });
    else if (rejectReview && data.action === 'review') {
      rejectReview = false;
      await route.fulfill({ status: 504, json: { error: { code: 'timeout' } } });
    } else
      await route.fulfill({
        json: data.action === 'check' ? { connected: true } : { review: aiReview },
      });
  });
  const routeActions = page.getByRole('button', { name: 'Route actions', exact: true });
  const review = page.getByRole('menuitem', { name: 'Review route plan', exact: true });
  const expectReviewHidden = async () => {
    await routeActions.click();
    await expect(review).toHaveCount(0);
    await page.keyboard.press('Escape');
  };
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'private-route.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1"><trk><name>Private route</name><trkseg><trkpt lat="47" lon="11"/><trkpt lat="47.01" lon="11.01"/></trkseg></trk></gpx>',
    ),
  });
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  const importedToast = activeToast.filter({ hasText: 'GPX imported with its original points' });
  if (await importedToast.isVisible()) {
    await importedToast.getByRole('button', { name: 'Dismiss notification' }).click();
  }
  await expectReviewHidden();
  expect(capabilityChecks).toBe(0);
  expect(requests).toHaveLength(0);

  await openConnections(page);
  const card = page
    .getByRole('list', { name: 'Planning assistant', exact: true })
    .getByRole('listitem');
  await card.getByRole('button', { name: 'Set up connection' }).click();
  const setup = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  await expect(setup.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
  const openAi = setup.getByRole('radio', { name: 'OpenAI', exact: true });
  const openRouter = setup.getByRole('radio', { name: 'OpenRouter', exact: true });
  await expect(openAi).toBeChecked();
  await expect(openRouter).not.toBeChecked();
  const model = setup.getByRole('button', { name: 'Model ID' });
  const modelOptions = page.getByRole('menuitemradio');
  await expect(model).toHaveText('gpt-6-luna');
  const showKey = setup.getByRole('button', { name: 'Show API key' });
  await showKey.hover();
  await expect(showKey).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await showKey.focus();
  await page.keyboard.press('Tab');
  await expect(model).toBeFocused();
  await expect(model).toHaveCSS('outline-style', 'solid');
  await expect(model).toHaveCSS('outline-offset', '-4px');
  const field = (await model.boundingBox())!;
  const arrow = (await model.locator('svg').boundingBox())!;
  expect(field.x + field.width - arrow.x - arrow.width).toBeGreaterThanOrEqual(12);
  await page.keyboard.press('Enter');
  await expect(modelOptions).toHaveText([
    'gpt-6-luna',
    'gpt-6-sol',
    'gpt-6.2-sol',
    'gpt-6.3-astra',
  ]);
  await page.keyboard.press('Escape');
  await expect(model).toBeFocused();
  await expect(
    setup.getByText(
      'Saving the AI connection is unavailable here. You can still connect until the tab reloads.',
    ),
  ).toBeVisible();
  await expect(setup.getByRole('checkbox', { name: 'Remember for 7 days' })).toBeDisabled();
  expect(capabilityChecks).toBeGreaterThan(0);
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(errorToast).toHaveText(/Enter an API key/);
  expect(requests).toHaveLength(0);
  await errorToast.getByRole('button', { name: 'Dismiss notification' }).click();
  await setup.getByLabel('API key', { exact: true }).fill('synthetic-openai-key');
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(errorToast).toHaveCount(1);
  await expect(errorToast).toContainText('The provider rejected the API key.');
  await expect(setup.getByRole('alert')).toHaveCount(0);
  await errorToast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(setup).toBeVisible();
  await setup.getByRole('button', { name: 'Close dialog' }).click();
  await expect(card.getByRole('status')).toHaveText('Not connected');
  await page.getByRole('button', { name: 'Back to map' }).click();
  await expectReviewHidden();
  await openConnections(page);
  await card.getByRole('button', { name: 'Set up connection' }).click();
  const key = setup.getByLabel('API key', { exact: true });
  await model.click();
  await page.getByRole('menuitemradio', { name: 'gpt-6-sol', exact: true }).click();
  await key.fill('discard-this-draft-key');
  await expect(key).toHaveAttribute('type', 'password');
  await setup.getByRole('button', { name: 'Show API key' }).click();
  await expect(key).toHaveAttribute('type', 'text');
  await setup.getByRole('button', { name: 'Hide API key' }).click();
  await expect(key).toHaveAttribute('type', 'password');
  await setup.getByRole('button', { name: 'Show API key' }).click();
  await openAi.focus();
  await openAi.press('ArrowRight');
  await expect(openRouter).toBeChecked();
  await expect(key).toBeEmpty();
  await expect(key).toHaveAttribute('type', 'password');
  await expect(model).toHaveText('openai/gpt-6-luna');
  await model.click();
  await expect(modelOptions).toHaveText([
    'openai/gpt-6-luna',
    'openai/gpt-6-sol',
    'openai/gpt-6.2-sol',
    'openai/gpt-6.3-astra',
    'anthropic/claude-sonnet-5.5',
    'google/gemini-3.1-flash-lite',
    'google/gemini-2.5-flash-lite',
    'google/gemini-4-neon',
    'deepseek/deepseek-v4.1-flash',
    'moonshotai/kimi-k3.1-pro',
    'xiaomi/mimo-v2.6-flash',
    'z-ai/glm-5.4',
  ]);
  await page
    .getByRole('menuitemradio', { name: 'google/gemini-3.1-flash-lite', exact: true })
    .click();
  await setup.getByText('Privacy and limits', { exact: true }).click();
  await expect(setup.getByText(/OpenRouter may forward the route summary/)).toBeVisible();
  await key.fill('synthetic-openrouter-key');
  acceptedKey = true;
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(card.getByRole('status')).toHaveText('Connected');
  expect(requests).toEqual([
    { provider: 'openai', model: 'gpt-6-luna', action: 'check' },
    { provider: 'openrouter', model: 'google/gemini-3.1-flash-lite', action: 'check' },
  ]);
  await card.getByRole('button', { name: 'Manage connection' }).click();
  const overview = setup.getByRole('region', { name: 'Connection overview' });
  await expect(overview).toContainText('OpenRouter');
  await expect(overview).toContainText('google/gemini-3.1-flash-lite');
  await setup.getByRole('button', { name: 'Change AI settings' }).click();
  await expect(model).toHaveText('google/gemini-3.1-flash-lite');
  await expect(key).toBeEmpty();
  await setup.getByRole('button', { name: 'Close dialog' }).click();

  await page.getByRole('button', { name: 'Back to map' }).click();
  await expect(page.getByRole('button', { name: 'Review route plan', exact: true })).toHaveCount(0);
  await routeActions.click();
  await expect(page.getByRole('menuitem', { name: 'Export', exact: true })).toBeVisible();
  await review.click();
  const preview = page.getByRole('dialog', { name: 'Review route plan' });
  const metrics = preview.getByRole('region', { name: 'Request preview' });
  await expect(metrics.getByText('Estimated moving time')).toBeVisible();
  await expect(metrics.getByText('Estimated total with pauses')).toBeVisible();
  await expect(metrics.getByText('Continuous track')).toBeVisible();
  await expect(metrics.getByText(/\bkm$/)).toBeVisible();
  await expect(metrics.getByText(/\bmin\b/).first()).toBeVisible();
  await expect(preview.getByText('Elevation gain')).toHaveCount(0);
  await expect(preview.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await expect(preview.getByRole('button', { name: 'Send to OpenRouter' })).toBeInViewport();
  expect(
    await preview
      .locator('.dialog-body')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await preview.screenshot({ path: testInfo.outputPath('ai-review-preview.png') });
  await context.setOffline(true);
  await expect(preview.getByRole('button', { name: 'Send to OpenRouter' })).toBeDisabled();
  await expect(warningToast).toContainText('An internet connection is required');
  expect(requests).toHaveLength(2);
  await context.setOffline(false);
  await expect(warningToast).toHaveCount(0);
  await preview.getByRole('button', { name: 'Send to OpenRouter' }).click();
  await expect(errorToast).toHaveCount(1);
  await expect(errorToast).toContainText('The AI provider timed out.');
  await expect(preview.getByRole('alert')).toHaveCount(0);
  await errorToast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(preview).toBeVisible();
  expect(requests).toHaveLength(3);
  await preview.getByRole('button', { name: 'Send to OpenRouter' }).click();
  await expect(preview.getByRole('status', { name: 'AI recommendations' })).toContainText(
    'Allow more time for breaks.',
  );
  for (const section of [
    'Pace and effort',
    'Break planning',
    'Time buffer',
    'What remains uncertain',
  ]) {
    await expect(preview.getByRole('heading', { name: section, exact: true })).toBeVisible();
  }
  await expect(metrics).toHaveCount(0);
  expect(requests[3]).toEqual(requests[2]);
  expect(requests[2]).toEqual({
    provider: 'openrouter',
    model: 'google/gemini-3.1-flash-lite',
    action: 'review',
    language: 'en',
    summary: {
      activity: expect.stringMatching(/^(cycling|hiking)$/),
      distanceMetres: expect.any(Number),
      movingSeconds: expect.any(Number),
      pauseSeconds: 0,
      details: expect.objectContaining({
        geometry: 'continuous',
        totalRange: { lowerSeconds: expect.any(Number), upperSeconds: expect.any(Number) },
      }),
    },
  });
  await expect(preview.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
  await expect(preview.getByRole('heading', { name: 'AI recommendations' })).toBeFocused();
  await preview.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(routeActions).toBeFocused();

  await openConnections(page);
  await card.getByRole('button', { name: 'Manage connection' }).click();
  await setup.getByRole('button', { name: 'Change AI settings' }).click();
  await openRouter.press('ArrowRight');
  await expect(setup.getByRole('radio', { name: 'DeepSeek' })).toBeChecked();
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(errorToast).toHaveText(/Enter an API key/);
  expect(requests).toHaveLength(4);
  await errorToast.getByRole('button', { name: 'Dismiss notification' }).click();
  await setup.getByRole('radio', { name: 'DeepSeek' }).press('ArrowLeft');
  await expect(openRouter).toBeChecked();
  await expect(key).toBeEmpty();
  await model.click();
  await page
    .getByRole('menuitemradio', { name: 'google/gemini-2.5-flash-lite', exact: true })
    .click();
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(setup).toBeHidden();
  expect(requests[4]).toEqual({
    provider: 'openrouter',
    model: 'google/gemini-2.5-flash-lite',
    action: 'check',
  });
  await card.getByRole('button', { name: 'Disconnect AI assistant' }).click();
  await page
    .getByRole('dialog', { name: 'Disconnect the AI assistant for this tab?' })
    .getByRole('button', { name: 'Disconnect', exact: true })
    .click();
  await page.getByRole('button', { name: 'Back to map' }).click();
  await expectReviewHidden();
  expect(requests).toHaveLength(5);

  await openConnections(page);
  await card.getByRole('button', { name: 'Set up connection' }).click();
  await setup.getByLabel('API key', { exact: true }).fill('synthetic-openai-key');
  await setup.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(card.getByRole('status')).toHaveText('Connected');
  await page.reload();
  await page.getByRole('button', { name: 'Restore draft', exact: true }).click();
  await openConnections(page);
  await expect(card.getByRole('status')).toHaveText('Not connected');
  await page.getByRole('button', { name: 'Back to map' }).click();
  await expectReviewHidden();
  expect(requests).toHaveLength(6);
});
test('remembered AI connection restores without the key in browser JavaScript and can be disconnected', async ({
  page,
  context,
}) => {
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  await page.route('**/api/github?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  const calls: string[] = [];
  const expiresAt = Date.now() + 604_800_000;
  const sessionId = 'a'.repeat(32);
  const changedSessionId = 'b'.repeat(32);
  let modelChanged = false;
  await page.route('**/api/ai-assistant', async (route) => {
    const request = route.request();
    const data = request.postDataJSON();
    const authorization = request.headers().authorization;
    if (data.action === 'capabilities') {
      expect(authorization).toBeUndefined();
      await route.fulfill({ json: { rememberAvailable: true } });
      return;
    }
    calls.push(data.action);
    if (data.action === 'check' && authorization) {
      expect(data.remember).toBe(true);
      expect(data.model).toBe('gpt-6-sol');
      expect(authorization).toBe('Bearer synthetic-remember-key');
      const url = new URL(request.url()).origin;
      await context.addCookies([
        { name: 'roamlet-ai-session', value: 'encrypted-opaque-placeholder', url, httpOnly: true },
        { name: 'roamlet-ai-remembered', value: '1', url },
      ]);
      await route.fulfill({ json: { connected: true, expiresAt, sessionId } });
      return;
    }
    expect(authorization).toBeUndefined();
    expect((await request.allHeaders()).cookie).toContain(
      'roamlet-ai-session=encrypted-opaque-placeholder',
    );
    if (data.action === 'session')
      await route.fulfill({
        json: { connected: true, provider: 'openai', model: 'gpt-6-sol', expiresAt, sessionId },
      });
    else if (data.action === 'check') {
      expect(data).toEqual({ action: 'check', provider: 'openai', model: 'gpt-6-luna', sessionId });
      modelChanged = true;
      await route.fulfill({ json: { connected: true, expiresAt, sessionId: changedSessionId } });
    } else if (data.action === 'review') {
      expect(modelChanged).toBe(true);
      expect(data.sessionId).toBe(changedSessionId);
      expect(data.model).toBe('gpt-6-luna');
      await route.fulfill({ json: { review: aiReview } });
    } else {
      expect(data.action).toBe('disconnect');
      await context.clearCookies({ name: /^roamlet-ai-/ });
      await route.fulfill({ json: { connected: false } });
    }
  });
  await openConnections(page);
  const card = page
    .getByRole('list', { name: 'Planning assistant', exact: true })
    .getByRole('listitem');
  await card.getByRole('button', { name: 'Set up connection' }).click();
  const settings = page.getByRole('dialog', { name: 'AI assistant connection settings' });
  const remember = settings.getByRole('checkbox', { name: 'Remember for 7 days' });
  const rememberLabel = settings.getByText('Remember for 7 days', { exact: true });
  await expect(remember).toBeEnabled();
  await expect(remember).toBeChecked();
  await rememberLabel.click();
  await expect(remember).not.toBeChecked();
  const rememberRow = settings.locator('label').filter({
    has: page.getByRole('checkbox', { name: 'Remember for 7 days' }),
  });
  const uncheckedBorder = await rememberRow.evaluate(
    (element) => getComputedStyle(element).borderColor,
  );
  const checkboxBox = (await remember.boundingBox())!;
  const labelBox = (await rememberLabel.boundingBox())!;
  expect(labelBox.x).toBeGreaterThan(checkboxBox.x + checkboxBox.width);
  expect(
    Math.abs(labelBox.y + labelBox.height / 2 - (checkboxBox.y + checkboxBox.height / 2)),
  ).toBeLessThan(2);
  await rememberLabel.click();
  await expect(remember).toBeChecked();
  await expect(rememberRow).not.toHaveCSS('border-color', uncheckedBorder);
  await settings.getByLabel('API key', { exact: true }).fill('synthetic-remember-key');
  await settings.getByRole('button', { name: 'Model ID' }).click();
  await page.getByRole('menuitemradio', { name: 'gpt-6-sol', exact: true }).click();
  await settings.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(card.getByRole('status')).toHaveText('Connected');
  expect(calls).toEqual(['check']);
  await page.reload();
  const routeActions = page.getByRole('button', { name: 'Route actions', exact: true });
  const review = page.getByRole('menuitem', { name: 'Review route plan', exact: true });
  await routeActions.click();
  await expect(review).toBeDisabled();
  await page.keyboard.press('Escape');
  expect(calls.slice(1)).toContain('session');
  expect(calls.filter((action) => action !== 'session')).toEqual(['check']);
  const readableStorage = await page.evaluate(
    () => `${document.cookie} ${JSON.stringify(localStorage)} ${JSON.stringify(sessionStorage)}`,
  );
  expect(readableStorage).not.toMatch(/synthetic-remember-key|encrypted-opaque-placeholder/);
  await openConnections(page);
  await card.getByRole('button', { name: 'Manage connection' }).click();
  await settings.getByRole('button', { name: 'Change AI settings' }).click();
  await expect(settings.getByLabel('API key', { exact: true })).toBeEmpty();
  await expect(remember).toBeChecked();
  await expect(remember).toBeDisabled();
  await settings.getByRole('button', { name: 'Model ID' }).click();
  await page.getByRole('menuitemradio', { name: 'gpt-6-luna', exact: true }).click();
  await settings.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(settings).toBeHidden();
  await page.getByRole('button', { name: 'Back to map' }).click();
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'route.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1"><trk><trkseg><trkpt lat="47" lon="11"/><trkpt lat="47.01" lon="11.01"/></trkseg></trk></gpx>',
    ),
  });
  await expect(page.getByRole('button', { name: 'Save route', exact: true })).toBeEnabled();
  const importedToast = page
    .locator('[data-sonner-toast][data-removed="false"]')
    .filter({ hasText: 'GPX imported with its original points' });
  if (await importedToast.isVisible()) {
    await importedToast.getByRole('button', { name: 'Dismiss notification' }).click();
  }
  await routeActions.click();
  await review.click();
  const preview = page.getByRole('dialog', { name: 'Review route plan' });
  await preview.getByRole('button', { name: 'Send to OpenAI' }).click();
  await expect(preview.getByText(aiReview.buffer)).toBeVisible();
  await page.keyboard.press('Escape');
  await openConnections(page);
  await card.getByRole('button', { name: 'Disconnect AI assistant' }).click();
  await page
    .getByRole('dialog', { name: 'Disconnect the AI assistant?' })
    .getByRole('button', { name: 'Disconnect', exact: true })
    .click();
  await expect(card.getByRole('status')).toHaveText('Not connected');
  await page.getByRole('button', { name: 'Back to map' }).click();
  await routeActions.click();
  await expect(review).toHaveCount(0);
  expect(calls.filter((action) => action !== 'session')).toEqual([
    'check',
    'check',
    'review',
    'disconnect',
  ]);
  expect((await context.cookies()).filter(({ name }) => name.startsWith('roamlet-ai-'))).toEqual(
    [],
  );
});
test('GitHub App modal backs up encrypted routes through same-origin functions and restores explicitly', async ({
  page,
}, testInfo) => {
  await page.route('**/api/google-calendar?**', (route) =>
    route.fulfill({ json: { available: false, connected: false } }),
  );
  let stored: Buffer | null = null;
  const entry = {
    id: 'roamlet-backups/11111111-1111-4111-8111-111111111111.roamlet',
    name: '11111111-1111-4111-8111-111111111111.roamlet',
    size: 0,
  };
  await page.route('**/api/github?**', async (route) => {
    const request = route.request();
    const action = new URL(request.url()).searchParams.get('action');
    expect(request.headers().authorization).toBeUndefined();
    if (action === 'session')
      await route.fulfill({
        json: {
          available: true,
          connected: true,
          login: 'example',
          installUrl: 'https://github.com/apps/roamlet/installations/new',
        },
      });
    else if (action === 'repositories')
      await route.fulfill({ json: { repositories: [{ owner: 'example', name: 'backups' }] } });
    else if (action === 'check') await route.fulfill({ json: {} });
    else if (action === 'upload') {
      expect(request.headers()['x-roamlet-request']).toBe('1');
      stored = request.postDataBuffer();
      expect(stored).not.toBeNull();
      expect(stored!.toString('utf8')).not.toContain('Split route');
      entry.size = stored!.length;
      await route.fulfill({ json: { backup: entry } });
    } else if (action === 'list') await route.fulfill({ json: { backups: stored ? [entry] : [] } });
    else if (action === 'download')
      await route.fulfill({ body: stored!, contentType: 'application/octet-stream' });
    else await route.fulfill({ json: {} });
  });
  await page.getByLabel('Import GPX file').setInputFiles({
    name: 'split.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1"><metadata><name>Split route</name></metadata><trk><trkseg><trkpt lat="47" lon="11"><ele>100</ele></trkpt><trkpt lat="47.01" lon="11.01"><ele>110</ele></trkpt></trkseg><trkseg><trkpt lat="48" lon="12"><ele>200</ele></trkpt><trkpt lat="48.01" lon="12.01"><ele>210</ele></trkpt></trkseg></trk></gpx>',
    ),
  });
  await page.getByRole('button', { name: 'Save route', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Save route', exact: true })
    .getByRole('button', { name: 'Save to library' })
    .click();
  await openConnections(page);
  await page.getByRole('button', { name: 'Manage connection' }).click();
  const modal = page.getByRole('dialog', { name: 'GitHub connection settings' });
  await modal.getByRole('button', { name: 'Load accessible repositories' }).click();
  await modal.getByRole('button', { name: 'Private repository' }).click();
  await page.getByRole('menuitemradio', { name: 'example/backups' }).click();
  await modal.getByRole('button', { name: 'Use this repository' }).click();
  await expect(modal.getByText('Connected to example/backups')).toBeVisible();
  await expect(modal.getByText('1 saved routes will be included')).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Create encrypted backup' })).toBeInViewport();
  await expect(modal.getByRole('button', { name: 'Private repository' })).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath('github-create-tab.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await modal.getByLabel('Backup password', { exact: true }).fill(password);
  await modal.getByLabel('Confirm backup password').fill(password);
  await modal.getByRole('button', { name: 'Create encrypted backup' }).click();
  const successToast = page.locator('[data-sonner-toast][data-type="success"]');
  const uploaded = successToast.filter({ hasText: 'Encrypted backup saved to GitHub.' });
  await expect(uploaded).toBeVisible();
  await uploaded.getByRole('button', { name: 'Dismiss notification' }).click();
  await modal.getByRole('tab', { name: 'Restore a backup' }).click();
  await modal.getByRole('button', { name: 'Refresh cloud backups' }).click();
  await modal.getByRole('button', { name: 'Cloud backup', exact: true }).click();
  await page
    .getByRole('menuitemradio', {
      name: `Date unknown · ${entry.name} · ${Math.ceil(entry.size / 1024)} KiB`,
    })
    .click();
  await modal.getByLabel('Restore password', { exact: true }).fill(password);
  await modal.getByRole('button', { name: 'Preview restoration' }).click();
  await expect(modal.getByText('1 conflicting routes')).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Conflicting routes' })).toContainText(
    'Import copies',
  );
  await modal.getByRole('button', { name: 'Conflicting routes' }).click();
  await expect(page.getByRole('menu')).toHaveClass(/planner-choice-menu/);
  await expect(page.getByRole('menuitemradio', { name: 'Import copies' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByRole('menuitemradio', { name: 'Skip existing routes' }).click();
  await expect(modal.getByRole('button', { name: 'Conflicting routes' })).toContainText(
    'Skip existing routes',
  );
  await modal.getByRole('button', { name: 'Conflicting routes' }).click();
  await page.getByRole('menuitemradio', { name: 'Import copies' }).click();
  await page.screenshot({
    path: testInfo.outputPath('github-restore-tab.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await modal.getByRole('button', { name: 'Import routes' }).click();
  const restored = successToast.filter({
    hasText: 'Library restored on this device. The current editor route is unchanged.',
  });
  await expect(restored).toBeVisible();
  await restored.getByRole('button', { name: 'Dismiss notification' }).click();
  await modal.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Back to map' }).click();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'My routes' }).click();
  await expect(page.getByRole('list', { name: 'Saved routes' }).getByRole('listitem')).toHaveCount(
    2,
  );
});
test('shared cookie-session status survives reload and logout synchronizes to another tab', async ({
  page,
  context,
}, testInfo) => {
  let authenticated = true;
  await context.route('**/api/github?**', (route) => {
    const action = new URL(route.request().url()).searchParams.get('action');
    if (action === 'logout') {
      authenticated = false;
      return route.fulfill({ json: {} });
    }
    if (action === 'session')
      return route.fulfill({
        json: {
          available: true,
          connected: authenticated,
          login: authenticated ? 'example' : undefined,
        },
      });
    return route.fulfill({ json: {} });
  });
  await openConnections(page);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('global-map-loader')).toHaveCount(0);
  await openConnections(page);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByTestId('global-map-loader')).toHaveCount(0);
  await openConnections(other);
  await expect(other.getByText('Connected', { exact: true })).toBeVisible();
  const disconnect = page.getByRole('button', { name: 'Disconnect GitHub', exact: true });
  await expect(disconnect).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('connected-connector-card.png'),
    animations: 'disabled',
  });
  await disconnect.click();
  const modal = page.getByRole('dialog', { name: 'Disconnect GitHub?' });
  await expect(modal.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await modal.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.getByText('Not connected', { exact: true })).toBeVisible();
  await expect(other.getByText('Not connected', { exact: true })).toBeVisible();
});
test('scalable catalog opens a Russian dark-theme modal and restores focus', async ({
  page,
}, testInfo) => {
  await page.route('**/api/github?**', (route) =>
    route.fulfill({
      json: {
        available: true,
        connected: false,
        installUrl: 'https://github.com/apps/roamlet/installations/new',
      },
    }),
  );
  await chooseSetting(page, 'Dark');
  await chooseSetting(page, 'Русский');
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Подключения', exact: true }).click();
  const setup = page
    .getByRole('heading', { name: 'GitHub', exact: true })
    .locator('xpath=ancestor::article')
    .getByRole('button', { name: 'Настроить подключение' });
  const screen = page.getByRole('region', { name: 'Подключения', exact: true });
  await expect(screen.getByText('Не подключён', { exact: true })).toBeVisible();
  await expect(screen.getByRole('textbox', { name: 'Поиск коннекторов' })).toHaveCount(0);
  await expect(
    screen.getByRole('list', { name: 'Резервные копии' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(screen.getByRole('list', { name: 'Календарь' }).getByRole('listitem')).toHaveCount(
    1,
  );
  await setup.click();
  const modal = page.getByRole('dialog', { name: 'Настройки подключения GitHub' });
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Войти через GitHub' })).toBeEnabled();
  await expect(modal.getByRole('button', { name: 'Done' })).toHaveCount(0);
  expect((await modal.textContent())?.toLowerCase()).not.toContain('пилот');
  const viewport = page.viewportSize()!;
  expect(await modal.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  await page.screenshot({
    path: testInfo.outputPath('github-app-modal-dark-ru.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(setup).toBeFocused();
});

test('connector errors use one Sonner toast while a dialog is open', async ({ page }) => {
  await page.route('**/api/github?**', (route) => {
    const action = new URL(route.request().url()).searchParams.get('action');
    return action === 'session'
      ? route.fulfill({ json: { available: true, connected: true, login: 'example' } })
      : route.fulfill({
          status: 502,
          json: { error: { code: 'network', message: 'untrusted upstream text' } },
        });
  });
  await openConnections(page);
  await page.getByRole('button', { name: 'Manage connection' }).click();
  const modal = page.getByRole('dialog', { name: 'GitHub connection settings' });
  await modal.getByRole('button', { name: 'Load accessible repositories' }).click();
  const toast = page.locator('[data-sonner-toast][data-type="error"]');
  await expect(toast).toHaveCount(1);
  await expect(toast).toContainText('Could not reach GitHub. Check your connection, then retry.');
  await expect(modal.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.getByText('Connection needs attention', { exact: true })).toBeVisible();
  await toast.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toHaveCount(0);
  await modal.getByRole('button', { name: 'Load accessible repositories' }).click();
  await expect(toast).toHaveCount(1);
  await modal.getByRole('button', { name: 'Done' }).click();
  await expect(toast).toHaveCount(1);
});

test('provider card rechecks connection with an accessible pending state', async ({
  page,
}, testInfo) => {
  let attempts = 0;
  let complete!: () => void;
  const pending = new Promise<void>((resolve) => {
    complete = resolve;
  });
  await page.route('**/api/github?**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('action') !== 'session')
      return route.fulfill({ json: {} });
    attempts++;
    if (attempts === 1)
      return route.fulfill({
        status: 502,
        json: { error: { code: 'network', message: 'synthetic failure' } },
      });
    await pending;
    return route.fulfill({ json: { available: true, connected: false } });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await chooseSetting(page, 'Русский');
  await page.getByRole('button', { name: 'Меню', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Подключения', exact: true }).click();
  const card = page
    .locator('.connector-card')
    .filter({ has: page.getByRole('heading', { name: 'GitHub', exact: true }) });
  await expect(card.getByText('Проверьте подключение', { exact: true })).toBeVisible();
  const retry = card.getByRole('button', { name: 'Повторить', exact: true });
  await expect(retry).toBeVisible();
  const settings = card.getByRole('button', { name: 'Настроить подключение', exact: true });
  await expect(settings).toHaveAttribute('data-variant', 'outline');
  const retryBox = (await retry.boundingBox())!;
  const settingsBox = (await settings.boundingBox())!;
  if (testInfo.project.name === 'desktop') {
    expect(settingsBox.y).toBe(retryBox.y);
    expect(settingsBox.x).toBeGreaterThan(retryBox.x + retryBox.width);
  } else {
    expect(settingsBox.y).toBeGreaterThan(retryBox.y + retryBox.height);
    expect(settingsBox.width).toBeCloseTo(retryBox.width, 0);
  }
  await settings.click();
  await expect(page.getByRole('dialog', { name: 'Настройки подключения GitHub' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
  await retry.focus();
  await page.keyboard.press('Enter');
  const checking = card.getByRole('button', { name: 'Проверяем подключение', exact: true });
  await expect(checking).toBeDisabled();
  await expect(checking).toHaveAttribute('aria-busy', 'true');
  await expect(checking.locator('svg')).toHaveClass(/connector-spinner/);
  const size = await checking.boundingBox();
  expect(size!.height).toBeGreaterThanOrEqual(44);
  expect(await card.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    (await card.boundingBox())!.width,
  );
  await page.screenshot({
    path: testInfo.outputPath('connector-check-pending.png'),
    animations: 'disabled',
  });
  complete();
  const setup = card.getByRole('button', { name: 'Настроить подключение', exact: true });
  await expect(setup).toBeEnabled();
  await expect(setup).toBeFocused();
  await expect(retry).toHaveCount(0);
  await expect(card.getByText('Не подключён', { exact: true })).toBeVisible();
  expect(attempts).toBe(2);
});

for (const theme of ['light', 'dark'] as const) {
  test(`connector groups have responsive cards and one primary action (${theme})`, async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name === 'desktop')
      await page.setViewportSize({ width: 1600, height: 900 });
    await page.route('**/api/github?**', (route) =>
      route.fulfill({ json: { available: true, connected: false } }),
    );
    await page.route('**/api/google-calendar?**', (route) =>
      route.fulfill({ json: { available: true, connected: false } }),
    );
    await chooseSetting(page, theme === 'dark' ? 'Dark' : 'Light');
    if (theme === 'dark') {
      await chooseSetting(page, 'Русский');
    }
    const labels =
      theme === 'dark'
        ? {
            menu: 'Меню',
            connections: 'Подключения',
            backups: 'Резервные копии',
            calendar: 'Календарь',
            setup: 'Настроить подключение',
          }
        : {
            menu: 'Menu',
            connections: 'Connections',
            backups: 'Backups',
            calendar: 'Calendar',
            setup: 'Set up connection',
          };
    await page.getByRole('button', { name: labels.menu, exact: true }).click();
    await page.getByRole('menuitem', { name: labels.connections, exact: true }).click();
    const screen = page.getByRole('region', { name: labels.connections, exact: true });
    await expect(screen.getByRole('textbox')).toHaveCount(0);
    await expect(screen.locator('[aria-pressed]')).toHaveCount(0);
    const backups = screen.getByRole('list', { name: labels.backups, exact: true });
    const calendar = screen.getByRole('list', { name: labels.calendar, exact: true });
    await expect(backups.getByRole('listitem')).toHaveCount(2);
    await expect(backups.getByRole('heading')).toHaveText(['Google Drive', 'GitHub']);
    await expect(calendar.getByRole('heading')).toHaveText(['Google Calendar']);
    const cards = screen.getByRole('listitem');
    for (const card of await cards.all()) {
      const action = card.getByRole('button', { name: labels.setup, exact: true });
      await expect(action).toBeEnabled();
      await expect(card.getByRole('button')).toHaveCount(1);
      await expect(action).toHaveAttribute('data-variant', 'default');
      const actionBox = (await action.boundingBox())!;
      const cardBox = (await card.boundingBox())!;
      expect(actionBox.height).toBeGreaterThanOrEqual(44);
      if (testInfo.project.name === 'desktop') {
        expect(actionBox.width).toBeLessThan(cardBox.width * 0.75);
      } else {
        expect(actionBox.width).toBeCloseTo(cardBox.width - 42, 0);
      }
      expect(await card.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(
        (await card.boundingBox())!.width,
      );
    }
    const first = (await backups.getByRole('listitem').nth(0).boundingBox())!;
    const second = (await backups.getByRole('listitem').nth(1).boundingBox())!;
    const calendarCard = (await calendar.getByRole('listitem').boundingBox())!;
    if (testInfo.project.name === 'mobile') {
      expect(second.y).toBeGreaterThan(first.y + first.height);
    } else {
      expect(second.y).toBe(first.y);
      expect(second.x).toBeGreaterThan(first.x + first.width);
      expect(
        (await screen.locator('.connections-content').boundingBox())!.width,
      ).toBeLessThanOrEqual(1000);
    }
    expect(calendarCard.width).toBeCloseTo(first.width, 0);
    expect(calendarCard.y).toBeGreaterThan(second.y + second.height);
    expect(await screen.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
    const setup = backups
      .getByRole('listitem')
      .nth(1)
      .getByRole('button', { name: labels.setup, exact: true });
    await setup.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(setup).toBeFocused();
    await page.screenshot({
      path: testInfo.outputPath(`connector-groups-${theme}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  });
}
