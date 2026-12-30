// Run after npm run build with the fixture server on :4173 and Playwright on NODE_PATH.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const extension = resolve(process.argv[2] ?? '.output/chrome-mv3');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, executablePath: process.env.CHROMIUM_BIN,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});

try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const extensionPage = await context.newPage();
  await extensionPage.goto(new URL('/popup.html', worker.url()).href);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const fixture = 'http://127.0.0.1:4173/opentabs-fixture.html';
  const name = page.locator('#demo-name');
  const email = page.locator('#demo-email');

  // Inspect only the test extension's closed shadow root; click with real input.
  async function overlay(selector, text) {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const find = node => node.nodeName === 'OPENTABS-ASSISTANT' ? node : node.children?.map(find).find(Boolean);
    const shadow = find(root)?.shadowRoots?.[0];
    if (!shadow) return;
    const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
    const { result } = await cdp.send('Runtime.callFunctionOn', {
      objectId: object.objectId, returnByValue: true,
      arguments: [{ value: selector }, { value: text }],
      functionDeclaration: `function(selector, text) {
        const el = [...this.querySelectorAll(selector)].find(item =>
          !text || item.textContent.trim() === text || item.getAttribute('aria-label') === text);
        if (!el || !el.getClientRects().length) return;
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }`,
    });
    return result.value;
  }
  async function until(check) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const result = await check();
      if (result) return result;
      await page.waitForTimeout(40);
    }
    const tasks = await extensionPage.evaluate(async () =>
      Object.entries(await chrome.storage.session.get(null)).filter(([key]) => key.startsWith('demo-task:')));
    assert.fail(`Timed out: ${check}; checkpoints: ${JSON.stringify(tasks)}`);
  }
  async function click(label) {
    // The bottom-anchored panel moves when the saved provider finishes loading.
    if (label === 'Fill demo form') await until(async () => !await overlay('[role=status]', 'Loading settings…'));
    let last;
    const point = await until(async () => {
      const next = await overlay('button', label);
      const still = next && last && next.x === last.x && next.y === last.y;
      last = next;
      return still && next;
    });
    await page.mouse.click(point.x, point.y);
  }
  // The panel restores itself after a reload unless it was closed.
  async function openPanel() {
    await page.waitForTimeout(400);
    if (!await overlay('button', 'Fill demo form')) await click('Open OpenTabs panel');
  }
  async function start() {
    await page.goto(fixture, { waitUntil: 'networkidle' });
    await openPanel();
    await click('Fill demo form');
    await until(() => overlay('.demo-cursor'));
    assert.equal(await name.inputValue(), '');
    assert.equal(await overlay('.demo-highlight'), undefined);
    await until(async () => await name.inputValue() === 'Alex Example');
    assert.equal(await email.inputValue(), '');
    assert.ok(await overlay('.demo-highlight'));
  }
  async function checkpoint(phase) {
    return until(() => extensionPage.evaluate(async phase => {
      const entries = await chrome.storage.session.get(null);
      return Object.entries(entries).find(([key, task]) =>
        key.startsWith('demo-task:') && task.phase === phase && task.completed === 1)?.[1];
    }, phase));
  }

  await start();
  await click('Stop');
  await checkpoint('stopped');
  assert.equal(await email.inputValue(), '');
  assert.equal(await overlay('.demo-cursor'), undefined);

  await start();
  await page.getByRole('link', { name: 'Leave the demo page' }).click();
  await page.waitForURL('**/interruption.html');
  await checkpoint('interrupted');
  assert.equal(await name.inputValue(), '');
  assert.equal(await email.inputValue(), '');

  await start();
  const before = await checkpoint('moving');
  const { targetInfos } = await cdp.send('Target.getTargets');
  const target = targetInfos.find(item => item.type === 'service_worker' && item.url === worker.url());
  await cdp.send('Target.closeTarget', { targetId: target.targetId });
  await extensionPage.evaluate(() => chrome.runtime.sendMessage({ type: 'background-check' }));
  assert.equal((await checkpoint('interrupted')).taskId, before.taskId);
  assert.equal(await email.inputValue(), '');

  await start();
  await email.fill('user@example.test');
  await checkpoint('failed');
  assert.equal(await email.inputValue(), 'user@example.test');

  await start();
  await until(() => overlay('[role=status]', 'Both demo fields filled and verified.'));
  assert.equal(await email.inputValue(), 'alex@example.test');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload({ waitUntil: 'networkidle' });
  await openPanel();
  await click('Fill demo form');
  await until(() => overlay('[role=status]', 'Both demo fields filled and verified.'));
  assert.equal(await overlay('.demo-cursor'), undefined);
  assert.ok(await overlay('.demo-highlight'));
  console.log(`Chromium ${context.browser().version()}: Stop, navigation, worker restart, stale edit, completion and reduced motion passed`);
} finally {
  await context.close();
}
