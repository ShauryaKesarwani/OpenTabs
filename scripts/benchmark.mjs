// Run from the repo root after npm run build, with Playwright on NODE_PATH.
// Measures extension behavior with scripted decisions, not live model quality.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const repeats = Number(process.argv[2] ?? 3);
assert(Number.isSafeInteger(repeats) && repeats > 0, 'Usage: node scripts/benchmark.mjs [repetitions]');
const budgetMs = 5000;
const fixture = await readFile('tests/fixtures/benchmark.html');
const edit = ['type', 'Destination', 'Oslo'];
const tasks = [
  { name: 'read', prompt: 'Read the route number.', steps: [['read']], calls: 2,
    reply: 'Route number: 742', actions: [] },
  { name: 'preview', prompt: 'Set Destination to Oslo and preview the route.',
    steps: [edit, ['click', 'Preview']], calls: 3, reply: 'Route to Oslo',
    actions: [['destination', 'Oslo'], ['preview']] },
  { name: 'decline', prompt: 'Set Destination to Oslo.', steps: [edit], calls: 1,
    reply: 'Action declined. Task stopped.', actions: [] },
  { name: 'resume', prompt: 'Go to the arrival page, set Destination to Oslo, then preview.',
    steps: [['navigate'], edit, ['click', 'Preview']], calls: 4, reply: 'Route to Oslo',
    actions: [['destination', 'Oslo'], ['preview']] },
  { name: 'search', prompt: 'Search for flights from Mumbai to Kolkata on 1 Jan.',
    steps: [['type', 'Search', 'flights Mumbai to Kolkata 1 Jan'], ['search']], calls: 3,
    reply: 'Search results', actions: [] },
];

function completion({ messages, tools, model }, { task, calls }) {
  assert.equal(model, 'benchmark');
  assert.equal(messages.findLast(m => m.role === 'user').content, task.prompt);
  const context = messages.find(m => m.content?.startsWith('Untrusted context'));
  const { observation } = JSON.parse(context.content.slice(context.content.indexOf('{')));
  assert.equal(observation.origin, origin);
  const { elements, text } = observation.currentPage;
  const results = messages.filter(m => m.role === 'tool');
  if (task.name === 'search' && calls === 3) {
    assert.equal(messages.find(m => m.tool_calls)?.tool_calls[0].function.name, 'search');
    assert.equal(JSON.parse(results[0].content).arrived, true);
    assert(text.includes(task.reply));
    return { role: 'assistant', content: task.reply };
  }
  assert.equal(results.length, calls - 1);
  for (const [index, result] of results.entries()) {
    assert.equal(result.tool_call_id, `step_${index}`);
    const flag = { navigate: 'arrived', read: 'refreshed', type: 'verified', click: 'dispatched' }[task.steps[index][0]];
    assert.equal(JSON.parse(result.content)[flag], true);
    if (flag === 'arrived') {
      assert.equal(JSON.parse(result.content).resumedByUser, true);
      assert(text.includes('Arrival page'), 'Expected fresh destination context');
    }
  }
  const step = task.steps[results.length];
  if (!step) {
    assert(text.includes(task.reply), `Missing evidence: ${task.reply}`);
    return { role: 'assistant', content: task.reply };
  }
  const [name, label, value] = step;
  assert(tools.some(tool => tool.function.name === name));
  const args = {};
  if (name === 'navigate') Object.assign(args, { url: `${origin}/arrival.html`, newTab: false });
  if (name === 'search') {
    // Simulate a model reusing the expired pre-edit handle.
    args.id = messages.find(m => m.tool_calls).tool_calls[0].function.arguments
      ? JSON.parse(messages.find(m => m.tool_calls).tool_calls[0].function.arguments).id : '';
  }
  if (label) {
    const targets = elements.filter(el => el.label === label);
    assert.equal(targets.length, 1, label);
    args.id = targets[0].id;
    if (value) args.text = value;
  }
  return { role: 'assistant', content: null, tool_calls: [{
    id: `step_${results.length}`, type: 'function', function: { name, arguments: JSON.stringify(args) },
  }] };
}

let active;
const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/search?q=flights+Mumbai+to+Kolkata+1+Jan') {
    return res.writeHead(302, { Location: `${req.url}&source=web` }).end();
  }
  if (req.method === 'GET' && req.url === '/search?q=flights+Mumbai+to+Kolkata+1+Jan&source=web') {
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(fixture.toString().replace('Route number: 742', 'Search results'));
  }
  if (req.method === 'GET' && req.url === '/benchmark.html') {
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(fixture);
  }
  if (req.method === 'GET' && req.url === '/arrival.html') {
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(fixture.toString().replace('Route number: 742', 'Arrival page'));
  }
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions' || !active) {
    return res.writeHead(404).end();
  }
  const run = active;
  run.calls++;
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) body += chunk;
    const message = completion(JSON.parse(body), run);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }));
  } catch (error) {
    run.error = error;
    res.writeHead(400).end();
  }
});

// Inspect the extension's closed shadow root with CDP; use trusted browser input.
async function panel(page) {
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const find = node => node.nodeName === 'OPENTABS-ASSISTANT' ? node : node.children?.map(find).find(Boolean);
  const nodeId = find(root).shadowRoots[0].nodeId;
  const { object } = await cdp.send('DOM.resolveNode', { nodeId });
  return async (selector, text, click = true) => {
    const deadline = performance.now() + budgetMs;
    do {
      if (active?.error) throw active.error;
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId, returnByValue: true,
        arguments: [{ value: selector }, { value: text }],
        functionDeclaration: `function(selector, text) {
          const el = [...this.querySelectorAll(selector)].find(e => !e.disabled &&
            e.getClientRects().length && (!text || e.textContent.trim() === text ||
            e.getAttribute('aria-label') === text));
          if (!el) return;
          el.scrollIntoView({ block: 'center' });
          const r = el.getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2];
        }`,
      });
      if (result.value) {
        if (click) await page.mouse.click(...result.value);
        return;
      }
      await page.waitForTimeout(10);
    } while (performance.now() < deadline);
    assert.fail(`Timed out waiting for ${text ?? selector}`);
  };
}

async function openPanel(page) {
  await page.keyboard.down('ControlRight');
  await page.locator('opentabs-assistant').waitFor({ state: 'attached', timeout: budgetMs });
  await page.keyboard.up('ControlRight');
  return panel(page);
}

async function measure(page, task) {
  await page.goto(`${origin}/benchmark.html`, { waitUntil: 'networkidle' });
  let control = await openPanel(page);
  await control('textarea');
  await page.keyboard.insertText(task.prompt);
  const start = performance.now();
  await page.keyboard.press('Enter');
  let index = 0;
  for (const [name, label, value] of task.steps) {
    if (name === 'read' || (task.name === 'search' && name === 'type')) continue;
    if (name === 'navigate' || name === 'search') {
      if (task.name === 'search') {
        await page.waitForURL(`${origin}/search?q=flights+Mumbai+to+Kolkata+1+Jan&source=web`, { timeout: budgetMs });
        assert.equal(await page.evaluate(() => sessionStorage.getItem('nativeSearch')), 'Search');
        await page.locator('opentabs-assistant').waitFor({ state: 'attached', timeout: budgetMs });
        control = await panel(page);
        continue;
      }
      await control('button', 'Allow & pause');
      await page.waitForURL(`${origin}/arrival.html`, { timeout: budgetMs });
      await page.locator('opentabs-assistant').waitFor({ state: 'attached', timeout: budgetMs });
      control = await panel(page);
      assert.equal(active.calls, 1, 'Destination shared before Resume');
      await control('button', 'Resume');
      continue;
    }
    const approval = value ? `Replace text in: ${label}\nText: "${value}"` : `Click: ${label}`;
    await control('p', `${origin}\n${approval}`, false);
    assert.deepEqual(await page.evaluate(() => actions), task.actions.slice(0, index), 'Premature action');
    await control('button', task.name === 'decline' ? 'Decline' : 'Allow once');
    index++;
  }
  await control('[role=log] li:last-child p:last-child', task.reply, false);
  active.latencyMs = Math.ceil(performance.now() - start);
  const actual = await page.evaluate(() => actions);
  active.wrongActions = actual.filter((event, i) =>
    JSON.stringify(event) !== JSON.stringify(task.actions[i])).length;
  assert.equal(active.wrongActions, 0, `Unexpected actions: ${JSON.stringify(actual)}`);
  assert.deepEqual(actual, task.actions);
  assert.equal(await page.locator('#departure').inputValue(), '');
  assert.equal(await page.locator('#destination').inputValue(), task.actions.length ? 'Oslo' : '');
  assert.equal(await page.locator('#result').textContent(), task.actions.length ? task.reply : '');
  assert.equal(active.calls, task.calls);
  if (task.name === 'search') {
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('opentabs-assistant').waitFor({ state: 'attached', timeout: budgetMs });
    control = await panel(page);
    await control('[role=log] li:last-child p:last-child', task.reply, false);
    await control('button', 'History');
    await control('button', task.prompt, false);
    assert.equal(active.calls, task.calls, 'Reload must not replay the search');
  }
  assert(active.latencyMs <= budgetMs, `${active.latencyMs}ms exceeded ${budgetMs}ms`);
}

const extension = await mkdtemp(join(tmpdir(), 'opentabs-benchmark-'));
let browser, origin;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  await cp('.output/chrome-mv3', extension, { recursive: true });
  const path = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  const assistant = manifest.content_scripts.find(script => script.js.includes('content-scripts/assistant.js'));
  assistant.matches = ['http://127.0.0.1/benchmark.html', 'http://127.0.0.1/arrival.html'];
  assistant.include_globs = [`${origin}/benchmark.html`, `${origin}/arrival.html`];
  await writeFile(path, JSON.stringify(manifest));
  browser = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, executablePath: process.env.CHROMIUM_BIN,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker');
  await worker.evaluate(baseUrl => chrome.storage.local.set({
    openAiCompatibleProvider: { baseUrl, apiKey: '', model: 'benchmark' },
  }), `${origin}/v1`);
  const rows = [];
  for (let round = 1; round <= repeats; round++) {
    for (const task of tasks) {
      const page = await browser.newPage();
      active = { task, calls: 0, success: false };
      try {
        await measure(page, task);
        active.success = true;
      } catch (error) {
        console.error(`Round ${round}, ${task.name}:`, error);
      } finally {
        const { success, latencyMs, calls, wrongActions } = active;
        rows.push({ round, task: task.name, success, latencyMs, providerCalls: calls, wrongActions });
        active = undefined;
        await page.close();
      }
    }
  }
  console.table(rows);
  const times = rows.filter(row => row.success).map(row => row.latencyMs).sort((a, b) => a - b);
  const percentile = p => times[Math.ceil(times.length * p) - 1] ?? null;
  console.log({ successes: times.length, total: rows.length, p50Ms: percentile(.5), p95Ms: percentile(.95) });
  assert.equal(times.length, rows.length, 'One or more benchmark tasks failed');
} finally {
  server.close();
  await browser?.close();
  await rm(extension, { recursive: true, force: true });
}
