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
    steps: [['type', 'Search', 'flights Mumbai to Kolkata 1 Jan'], ['search']], calls: 2,
    reply: 'Search results', actions: [] },
  { name: 'hello', prompt: 'search hello', steps: [['search']], calls: 1,
    reply: 'Search results', actions: [] },
  { name: 'retry', prompt: 'search hello', steps: [['search']], calls: 1,
    reply: 'Search results', actions: [] },
  { name: 'weather', prompt: 'find flights in skyscanner for mum to kolkata', steps: [['search']], calls: 1,
    query: 'skyscanner+flights+Mumbai+to+kolkata', reply: 'Search results', actions: [] },
  { name: 'followup', prompt: 'can u not click on search button or hit enter for me', steps: [['search']], calls: 1,
    query: 'skyscanner+flights+Mumbai+to+Kolkata', reply: 'Search results', actions: [] },
  { name: 'keyboard', prompt: 'Highlight the next suggestion.', steps: [['press', 'Airport', 'ArrowDown']], calls: 2,
    reply: 'Highlighted Kolkata', actions: [] },
  { name: 'inline', prompt: 'search timetables', steps: [], calls: 1,
    reply: 'Updated timetables', actions: [] },
  { name: 'flight', prompt: 'Find flights from Mumbai to Kolkata on 1 January.',
    steps: [], calls: 2, reply: 'Route selected', actions: [] },
  { name: 'screen', prompt: 'Check the visible layout.', steps: [['screenshot']], calls: 2,
    reply: 'Layout checked', actions: [] },
];

function completion({ messages, tools, model }, { task, calls }) {
  assert.equal(model, 'benchmark');
  const userMessages = messages.filter(m => m.role === 'user' && typeof m.content === 'string');
  if (task.name === 'flight' && calls === 2) assert.match(userMessages.pop().content, /last response was invalid/);
  assert.equal(userMessages.at(-1).content, task.prompt);
  const context = messages.find(m => typeof m.content === 'string' && m.content.startsWith('Untrusted context'));
  const { observation } = JSON.parse(context.content.slice(context.content.indexOf('{')));
  assert.equal(observation.origin, origin);
  const { elements, text } = observation.currentPage;
  const results = messages.filter(m => m.role === 'tool');
  if (task.name === 'inline') {
    assert.equal(JSON.parse(results.at(-1).content).inPlace, true);
    assert.ok(text.includes(task.reply));
    return { role: 'assistant', content: task.reply };
  }
  if (task.name === 'keyboard' && calls === 2) {
    assert.equal(JSON.parse(results[0].content).activeOptionChanged, true);
    assert.ok(text.includes(task.reply));
    return { role: 'assistant', content: task.reply };
  }
  if (task.name === 'screen' && calls === 2) {
    assert.match(messages.at(-1).content[1].image_url.url, /^data:image\/jpeg;base64,/);
    assert.equal(JSON.parse(results[0].content).reviewed, true);
    return { role: 'assistant', content: task.reply };
  }
  assert(!JSON.stringify(messages).includes('data:image/'));
  if (task.name === 'flight') {
    assert.deepEqual(messages.filter(m => m.tool_calls).map(m => m.tool_calls[0].function.name),
      ['type', 'click', 'type', 'click', 'click', 'click']);
    assert.ok(text.includes('Mumbai (BOM) to Kolkata (CCU), 1 January'));
    if (calls === 1) return { role: 'assistant', content: null, tool_calls: [
      { function: { name: 'click', arguments: '{}' } },
    ] };
    return { role: 'assistant', content: task.reply };
  }
  if (task.steps.at(-1)[0] === 'search' && calls === task.calls) {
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
  if (label) {
    const targets = elements.filter(el => el.label === label && (name !== 'type' || el.role === 'textbox'));
    assert.equal(targets.length, 1, label);
    args.id = targets[0].id;
    if (value) args[name === 'press' ? 'key' : 'text'] = value;
  }
  return { role: 'assistant', content: null, tool_calls: [{
    id: `step_${results.length}`, type: 'function', function: { name, arguments: JSON.stringify(args) },
  }] };
}

let active;
const server = createServer(async (req, res) => {
  const queries = ['flights+Mumbai+to+Kolkata+1+Jan', 'hello', ...tasks.flatMap(t => t.query ? [t.query] : [])];
  if (req.method === 'GET' && queries.some(q => req.url === `/search?q=${q}`)) {
    return res.writeHead(302, { Location: `${req.url}&source=web` }).end();
  }
  if (req.method === 'GET' && queries.some(q => req.url === `/search?q=${q}&source=web`)) {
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
  if (task.name === 'retry') await page.locator('textarea[name=q]').fill('hello');
  if (task.name === 'inline') await page.evaluate(() => {
    document.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      setTimeout(() => { document.querySelector('p').textContent = 'Updated timetables'; }, 80);
    });
  });
  if (task.query) await page.evaluate(followup => {
    history.replaceState({}, '', '/search?q=weather');
    document.querySelector('textarea').value = followup ? 'skyscanner flights Mumbai to Kolkata' : 'weather';
    document.querySelector('p').textContent = 'Weather';
    document.querySelector('#search-arrow').remove();
    document.querySelector('form').insertAdjacentHTML('beforeend', '<button type="button">AI Mode</button>');
  }, task.name === 'followup');
  if (task.name === 'keyboard') await page.evaluate(() => {
    const input = document.createElement('input');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-label', 'Airport');
    input.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown' || event.target !== document.activeElement) return;
      event.preventDefault();
      input.setAttribute('aria-activedescendant', 'ccu');
      document.querySelector('p').textContent = 'Highlighted Kolkata';
    });
    document.body.prepend(input);
  });
  if (task.name === 'flight') await page.evaluate(() => {
    const nextYear = new Date().getFullYear() + Number(new Date().getMonth() > 0 || new Date().getDate() > 1);
    document.querySelector('main').outerHTML = `<form>
      <label id="from">From</label><input role="combobox" aria-labelledby="from" aria-controls="suggestions">
      <label id="to">To</label><input role="combobox" aria-labelledby="to" aria-controls="suggestions">
      <ul id="suggestions" role="listbox"></ul>
      <button type="button">Depart</button>
      <button type="button" hidden aria-label="Friday, 1 January ${nextYear}">1</button>
      <p></p></form><input id="departure"><input id="destination"><p id="result"></p>`;
    const list = document.querySelector('ul');
    const selected = [];
    for (const input of document.querySelectorAll('[role=combobox]')) {
      input.addEventListener('input', () => setTimeout(() => {
        if (document.activeElement !== input) return;
        for (const city of ['Muli (MUM)', input.value === 'Mumbai' ? 'Mumbai (BOM)' : 'Kolkata (CCU)']) {
          const option = document.createElement('li');
          option.setAttribute('role', 'option');
          option.textContent = city;
          option.addEventListener('click', () => {
            selected.push(city);
            input.value = city;
            list.replaceChildren();
          });
          list.append(option);
        }
      }, 90));
    }
    const [depart, day] = document.querySelectorAll('form button');
    depart.addEventListener('click', () => { day.hidden = false; });
    day.addEventListener('click', () => {
      document.querySelector('form p').textContent = selected.join(' to ') + ', 1 January';
      day.hidden = true;
    });
  });
  let control = await openPanel(page);
  await control('textarea');
  await page.keyboard.insertText(task.prompt);
  const start = performance.now();
  await page.keyboard.press('Enter');
  if (task.name === 'flight') {
    await control('.action-pointer span', 'type', false);
    await control('.action-pointer span', 'click', false);
  }
  let index = 0;
  for (const [name, label, value] of task.steps) {
    if (name === 'screenshot') {
      await control('img[alt="Screenshot to share once"]', undefined, false);
      assert.equal(active.calls, 1);
      await control('button', 'Share once');
      continue;
    }
    if (name === 'press') {
      await control('p', `${origin}\nPress ${value} on: ${label}`, false);
      await control('button', 'Allow once');
      continue;
    }
    if (name === 'read' || (task.name === 'search' && name === 'type')) continue;
    if (name === 'navigate' || name === 'search') {
      if (name === 'search') {
        if (task.name === 'followup') {
          assert.equal(active.calls, 0);
          await control('button', 'Allow & continue');
        }
        const query = task.query ?? (task.name === 'search' ? 'flights+Mumbai+to+Kolkata+1+Jan' : 'hello');
        await page.waitForURL(`${origin}/search?q=${query}&source=web`, { timeout: budgetMs });
        assert.equal(await page.evaluate(() => sessionStorage.getItem('arrowClicks')), task.query ? null : '1');
        assert.equal(await page.evaluate(() => sessionStorage.getItem('nativeSearch')), task.query ? 'missing' : 'Search');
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
  if (task.name === 'inline') {
    assert.equal(await page.evaluate(() => sessionStorage.getItem('arrowClicks')), '1');
    assert.equal(active.calls, task.calls);
    assert.equal(await page.locator('textarea[name=q]').inputValue(), 'timetables');
    active.wrongActions = 0;
    return;
  }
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
  // Temporary isolated profile only: captureVisibleTab requires activeTab or <all_urls>.
  manifest.host_permissions = ['<all_urls>'];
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
    openAiCompatibleProvider: { baseUrl, apiKey: '', model: 'benchmark', chatMetadata: { id: 'benchmark', imageInput: true } },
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
