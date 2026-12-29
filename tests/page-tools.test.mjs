import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pageAction } from '../src/protocol/page-tools.ts';

test('only bounded, strict page actions are exposed to the provider', () => {
  for (const request of [
    { tool: 'read', script: 'alert(1)' }, { tool: 'scroll', direction: 'left' },
    { tool: 'describe', id: 'id' }, { tool: 'click', id: '' },
    { tool: 'type', id: 'id', text: 'x'.repeat(2001) },
    { tool: 'search', id: '1.1', url: 'https://other.invalid' },
  ]) assert.equal(pageAction.safeParse(request).success, false);
});

// Runs in the controlled browser fixture below.
async function exercise(createPageTools) {
  const run = createPageTools();
  const read = () => run({ tool: 'read' });
  const input = document.querySelector('input');
  const button = document.querySelector('button');
  let clicks = 0;
  let edits = 0;
  button.addEventListener('click', () => clicks++);
  input.addEventListener('input', () => edits++);
  const snapshot = await read();
  const [field, toggle] = snapshot.elements;
  const description = await run({ tool: 'describe', id: field.id });
  input.value = 'user edit';
  const type = id => run({ tool: 'type', id, text: 'new' });
  const changed = await type(field.id);
  const preserved = input.value;
  const next = await read();
  const fresh = next.elements[0].id;
  document.querySelector('h1').append('!');
  await Promise.resolve();
  document.querySelector('h1').textContent = 'Public';
  const typed = await type(fresh);
  const replay = await type(fresh);
  const click = id => run({ tool: 'click', id });
  const old = (await read()).elements[1].id;
  button.textContent = 'Delete';
  const renamed = await click(old);
  button.textContent = 'Show more';
  const beforeNavigation = (await read()).elements[1].id;
  history.pushState({}, '', '#other');
  const navigated = await click(beforeNavigation);
  const clicked = await click((await read()).elements[1].id);
  document.body.insertAdjacentHTML('afterbegin', `<select aria-label="Region"><option>East</option><option>West</option></select>
    <p style="position:absolute;top:130vh">Below viewport</p><style>/* never share */</style>`);
  const forms = await run({ tool: 'read', mode: 'forms' });
  const region = forms.elements[0];
  const selected = await run({ tool: 'select', id: region.id, index: 1 });
  const interactive = await run({ tool: 'read', mode: 'interactive' });
  const full = await run({ tool: 'read', mode: 'full' });
  const article = await run({ tool: 'read', mode: 'article' });
  const modes = [forms.text, forms.elements.map(item => item.role), selected.verified,
    document.querySelector('select').value, interactive.text, full.text, full.elements.length,
    article.text?.includes('Below viewport')];
  const optionId = (await read()).elements[0].id;
  document.querySelector('option').value = 'changed';
  const option = await run({ tool: 'select', id: optionId, index: 0 });
  const oldInput = (await read()).elements[1].id;
  input.replaceWith(input.cloneNode());
  const replaced = await type(oldInput);
  const form = document.createElement('form');
  form.action = location.href.split('#')[0];
  form.setAttribute('role', 'search');
  form.innerHTML = '<input type="search" name="q" aria-label="Search" value="Kolkata"><button>Search</button>';
  document.body.prepend(form);
  const search = async () => (await read()).elements[0];
  const initial = await search();
  form.method = 'post';
  const staleSearch = await run({ tool: 'search', id: initial.id });
  const blocked = [(await search()).search];
  form.method = 'get';
  form.action = 'https://other.invalid/search';
  blocked.push((await search()).search);
  form.action = location.href.split('#')[0];
  form.querySelector('input').addEventListener('input', event => {
    event.target.replaceWith(event.target.cloneNode());
  });
  const edit = await run({ tool: 'type', id: (await search()).id, text: 'Mumbai' });
  const refreshed = await search();
  const recovered = await run({ tool: 'describe', id: refreshed.id });
  form.insertAdjacentHTML('beforeend', '<input type="hidden" name="redirect" value="changed">');
  const drift = await run({ tool: 'describe', id: refreshed.id });
  form.insertAdjacentHTML('beforeend', '<input type="file" name="resume">');
  blocked.push((await search()).search);
  form.remove();
  const tools = document.createElement('div');
  tools.innerHTML = `<button aria-label="Choose cabin class"><svg aria-hidden="true"></svg></button>
    <input type="button" value="Price alerts"><div role="button" tabindex="0">View schedule</div>
    <button>Confirm purchase</button><form method="post"><input type="text" aria-label="Order" role="combobox">
    <button>Send</button></form>`;
  document.body.prepend(tools);
  const observed = (await read()).elements.slice(0, 4);
  const pressed = [];
  tools.querySelector('button').addEventListener('click', () => pressed.push('activated'));
  tools.querySelector('form').addEventListener('submit', e => { e.preventDefault(); pressed.push('submitted'); });
  tools.querySelector('form').addEventListener('keydown', () => pressed.push('unsafe'));
  await run({ tool: 'press', id: observed[0].id, key: 'Enter' });
  const unsafe = await run({ tool: 'press', id: (await read()).elements[3].id, key: 'Enter' });
  tools.remove();
  const scroll = await run({ tool: 'scroll', direction: 'down' });
  return { snapshot, description, preserved, typed, edits, clicks, clicked, scroll, modes,
    controls: observed.map(e => e.label), pressed, refused: !!unsafe.error,
    guarded: !!initial.search && !!staleSearch.error && blocked.every(flag => !flag),
    remount: [edit.searchReady, recovered.query, drift.stale],
    rejected: [changed, replay, renamed, navigated, option, replaced].every(result => !!result.error),
    rotated: fresh !== field.id && fresh !== toggle.id };
}

test('filtered snapshot, approvals, stale handles, verified edits and clicks', {
  skip: !process.env.CHROMIUM_BIN && 'Set CHROMIUM_BIN to run the headless browser fixture',
}, async t => {
  const { build } = await import('vite');
  const bundle = await build({ configFile: false, logLevel: 'silent', build: {
    write: false, lib: { entry: 'src/browser/page-tools.ts', formats: ['iife'], name: 'PageTools' },
  } });
  const dir = mkdtempSync(join(tmpdir(), 'page-tools-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'fixture.html');
  writeFileSync(join(dir, 'tools.js'), bundle[0].output[0].code);
  writeFileSync(file, `<!doctype html><body style="height:200vh">
    <h1>Public</h1><label>Query<input value="secret value"></label>
    <button type="button">Show more</button><button type="button">Buy now</button>
    <form><button>Search</button></form>
    <label for="resume">Résumé (local test only)</label><input type="file" id="resume">
    <div hidden><input type="file" aria-label="Hidden attachment"></div>
    <input type="password" aria-label="Hidden"><input name="api_key" aria-label="Code">
    <textarea readonly>draft</textarea><div contenteditable>draft</div>
    <div hidden>hidden</div><div data-private>personal</div><opentabs-assistant>chat</opentabs-assistant>
    <script src="tools.js"></script><script>
    (${exercise})(PageTools.createPageTools).then(result => document.body.textContent = JSON.stringify(result))
      .catch(error => document.body.textContent = error.stack);
    </script>`);
  const html = execFileSync(process.env.CHROMIUM_BIN, [
    '--headless', '--no-sandbox', `--user-data-dir=${dir}/profile`, '--dump-dom', `file://${file}`,
  ], { encoding: 'utf8', timeout: 20000 });
  const result = JSON.parse(html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1]);
  const [{ id: first }, { id: second }] = result.snapshot.elements;
  assert.deepEqual(result, {
    snapshot: { text: 'Public', uploads: ['Résumé (local test only)'], elements: [
      { id: first, role: 'textbox', label: 'Query', filled: true }, { id: second, role: 'button', label: 'Show more' },
    ] },
    description: { label: 'Query' }, preserved: 'user edit', typed: { verified: true },
    edits: 1, clicks: 1, clicked: { dispatched: true }, scroll: { scrolled: true },
    modes: ['', ['select','textbox'], true, 'West', '', 'Below viewport Public', 0, true],
    rejected: true, rotated: true, guarded: true, remount: [true, 'Mumbai', true],
    controls: ['Choose cabin class', 'Price alerts', 'View schedule', 'Order'], pressed: ['activated'], refused: true,
  });
});
