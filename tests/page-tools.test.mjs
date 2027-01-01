import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { pageAction } from '../src/protocol/page-tools.ts';

test('only bounded, strict page actions are exposed to the provider', () => {
  for (const request of [
    { tool: 'read', script: 'alert(1)' }, { tool: 'scroll', direction: 'left' },
    { tool: 'describe', id: 'id' }, { tool: 'click', id: '' },
    { tool: 'type', id: 'id', text: 'x'.repeat(2001) },
    { tool: 'search', id: '1.1' }, { tool: 'type', id: 'id', text: 'a', approved: true },
  ]) assert.equal(pageAction.safeParse(request).success, false);
});

// Runs in the controlled browser fixture below.
async function exercise(createPageTools) {
  const run = createPageTools();
  const observe = () => run({ tool: 'observe', detail: 'balanced' });
  const read = level => level ? run({ tool: 'read', level }) : observe();
  const find = async (label, mode) => (await read(mode)).elements.find(e => e.label === label);
  const add = html => {
    const box = document.createElement('div');
    box.innerHTML = html;
    document.body.prepend(box);
    return box;
  };
  const out = {};
  const input = document.querySelector('input');
  const button = document.querySelector('button');
  let clicks = 0;
  button.addEventListener('click', () => clicks++);

  const snapshot = await read();
  out.text = snapshot.text;
  out.uploads = snapshot.uploads;
  out.elements = snapshot.elements.map(({ id, ...rest }) => rest);
  const [field, toggle] = snapshot.elements;
  out.description = await run({ tool: 'describe', id: field.id });
  input.value = 'user edit';
  const type = (id, text = 'new') => run({ tool: 'type', id, text });
  out.userEdit = [(await type(field.id)).reason, input.value];
  out.stableId = (await read()).elements[0].id === field.id;
  out.typed = await type(field.id);
  out.replay = (await type(field.id)).reason;
  out.ownEdit = (await find('Query')).value;

  await read();
  button.textContent = 'Delete';
  out.riskChanged = (await run({ tool: 'click', id: toggle.id })).reason;
  button.textContent = 'Show fewer';
  await read();
  button.textContent = 'Show more';
  out.clicked = await run({ tool: 'click', id: toggle.id });
  out.clicks = clicks;
  await read();
  input.replaceWith(input.cloneNode());
  out.replaced = (await type(field.id)).reason;

  const select = add('<select aria-label="Region"><option>East</option><option>West</option></select>');
  const region = await find('Region');
  out.selected = [await run({ tool: 'select', id: region.id, index: 1 }), select.firstChild.value];
  await read();
  select.querySelector('option').value = 'changed';
  out.optionChanged = (await run({ tool: 'select', id: region.id, index: 0 })).reason;
  select.remove();

  // Enter reaches the page first, then does what the browser would have done.
  const pressed = [];
  const search = add(`<form role="search"><textarea name="q" role="combobox" aria-label="Search"></textarea>
    <button>Search</button></form>`);
  search.addEventListener('submit', e => { e.preventDefault(); pressed.push(new FormData(e.target).get('q')); });
  const box = await find('Search');
  out.searchRisk = (await run({ tool: 'describe', id: box.id })).submitRisk;
  await run({ tool: 'type', id: box.id, text: 'kolkata', submit: true });
  search.firstChild.method = 'post';
  out.postRisk = (await run({ tool: 'describe', id: (await find('Search')).id })).submitRisk;
  search.remove();

  // A launcher field moves focus to its own overlay input, as Google Flights does.
  const overlay = add(`<input role="combobox" aria-label="Where to?"><div hidden><input aria-label="Where else?"></div>`);
  const [launcher, inner] = overlay.querySelectorAll('input');
  launcher.addEventListener('focus', () => { inner.parentElement.hidden = false; inner.focus(); });
  out.moved = await type((await find('Where to?')).id, 'Kolkata');
  out.movedValue = [launcher.value, inner.value];
  overlay.remove();

  // Its date overlay opens a moment after the click, over the field that already took the text.
  const dates = add(`<input aria-label="Departure"><div role="dialog" aria-modal="true" hidden style="position:fixed;inset:0;background:#fff">
    <input aria-label="Departure"></div>`);
  const [closed, open] = dates.querySelectorAll('input');
  closed.addEventListener('click', () => setTimeout(() => { closed.value = ''; open.parentElement.hidden = false; }, 200));
  out.late = [await type((await find('Departure')).id, '2 January 2027'), open.value];
  dates.remove();

  const spinner = add('<div role="progressbar">Loading results</div>');
  setTimeout(() => { spinner.textContent = 'Two results'; }, 1500);
  out.loading = [(await read()).loading];
  await run({ tool: 'settle' });
  out.loading.push((await read()).text.startsWith('Two results'));
  spinner.remove();

  const widgets = add(`<button aria-label="Choose cabin class"><svg aria-hidden="true"></svg></button>
    <input type="button" value="Price alerts"><div style="cursor:pointer">View schedule</div>
    <label>Nonstop<input type="checkbox"></label><button>Pay now</button><button>Sign in</button><div class="host"></div>`);
  widgets.querySelector('.host').attachShadow({ mode: 'open' }).innerHTML = '<button>In shadow</button>';
  out.controls = (await read()).elements.slice(0, 6).map(e => [e.label, e.role, !!e.needsApproval]);
  widgets.querySelector('button').addEventListener('click', () => pressed.push('activated'));
  await run({ tool: 'press', id: (await find('Choose cabin class')).id, keys: ['Enter'] });
  await run({ tool: 'click', id: (await find('Nonstop')).id });
  out.checked = (await find('Nonstop')).checked;
  widgets.remove();
  out.pressed = pressed;

  const modal = add(`<div role="dialog" aria-modal="true" style="position:fixed;inset:0;background:#fff"><button>Close</button></div>`);
  const behind = await read();
  out.modal = [behind.modal, behind.elements[0].label, behind.elements.slice(1).every(e => e.covered)];
  modal.remove();

  // Positions reach a canvas, a plain cell and a real control, never a private field.
  const board = add(`<canvas width="200" height="100" style="position:fixed;left:0;top:0;z-index:9"></canvas>
    <div style="position:fixed;left:0;top:100px;width:200px;height:40px;z-index:9">Cell</div>
    <button style="position:fixed;left:0;top:140px;width:200px;height:40px;z-index:9">Delete all</button>
    <input type="password" style="position:fixed;left:0;top:180px;width:200px;height:40px;z-index:9">`);
  const hits = [];
  for (const type of ['mousedown', 'contextmenu', 'keydown']) board.addEventListener(type, e => hits.push([type, e.target.tagName, e.button]));
  const at = top => ({ x: 50 / innerWidth * 1000, y: top / innerHeight * 1000 });
  out.unreviewed = (await run({ tool: 'click_at', ...at(50) })).stale;
  out.points = [];
  for (const top of [50, 120, 160, 200]) {
    const { label, role, risk, failed } = await run({ tool: 'describe-point', ...at(top) });
    out.points.push(failed ? 'refused' : [label, role, risk]);
    if (top < 150) await run({ tool: 'click_at', ...at(top), ...(top === 50 && { button: 'right' }) });
  }
  out.hits = hits;
  const { layout, elements: placed, viewport } = await read('layout');
  out.layout = [layout.find(e => e.kind === 'canvas').at.startsWith('0,0,'), !!viewport, /^#/.test(placed.find(e => e.label === 'Delete all').color)];
  document.body.addEventListener('keydown', e => hits.push([e.key]), { once: true });
  await run({ tool: 'press', keys: ['ArrowLeft'] });
  out.pageKey = hits.at(-1);
  board.remove();

  add('<p style="position:absolute;top:350vh">Far below</p>');
  out.far = [(await read()).text.includes('Far below'), (await read('text')).text.includes('Far below'), (await read('controls')).text];
  out.scroll = await run({ tool: 'scroll', direction: 'down' });
  return out;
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
  writeFileSync(file, `<!doctype html><body style="height:500vh">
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
    '--headless', '--no-sandbox', '--virtual-time-budget=60000', `--user-data-dir=${dir}/profile`, '--dump-dom', pathToFileURL(file).href,
  ], { encoding: 'utf8', timeout: 20000 });
  const result = JSON.parse(html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1]);
  assert.deepEqual(result, {
    text: 'Public', uploads: ['Résumé (local test only)'],
    elements: [{ role: 'textbox', label: 'Query', filled: true }, { role: 'button', label: 'Show more' },
      { role: 'button', label: 'Buy now' }, { role: 'button', label: 'Search' },
      { role: 'textbox', label: 'Text editor', filled: true }],
    description: { label: 'Query', role: 'textbox', risk: 'none', paymentPage: false, submitRisk: 'commit' },
    userEdit: ['value', 'user edit'], stableId: true, typed: { verified: true }, replay: 'expired-id', ownEdit: 'new',
    riskChanged: 'identity', clicked: { dispatched: true }, clicks: 1, replaced: 'removed',
    selected: [{ verified: true }, 'West'], optionChanged: 'value',
    searchRisk: 'none', postRisk: 'commit',
    moved: { verified: true, movedToFocusedField: true }, movedValue: ['', 'Kolkata'],
    late: [{ verified: true, movedToFocusedField: true }, '2 January 2027'],
    controls: [['Choose cabin class', 'button', false], ['Price alerts', 'button', false], ['View schedule', 'button', false],
      ['Nonstop', 'checkbox', false], ['Pay now', 'button', true], ['In shadow', 'button', false]],
    loading: [true, true], checked: true, pressed: ['kolkata', 'activated'], modal: [true, 'Close', true],
    unreviewed: true, points: [['canvas', 'surface', 'none'], ['Cell', 'surface', 'none'], ['Delete all', 'button', 'commit'], 'refused'],
    hits: [['mousedown', 'CANVAS', 2], ['contextmenu', 'CANVAS', 2], ['mousedown', 'DIV', 0], ['ArrowLeft']],
    layout: [true, true, true], pageKey: ['ArrowLeft'],
    far: [false, true, ''], scroll: { scrolled: true },
  });
});
