import assert from 'node:assert/strict';
import test from 'node:test';
import { installShortcut } from '../src/ui/shortcut.ts';
import { defaultShortcut, matchesShortcut, readShortcut, shortcutFrom, shortcutLabel } from '../src/settings/shortcut.ts';

test('only a continuous, trusted right Ctrl hold opens once, even after reinjection', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const listeners = new Map();
  globalThis.window = globalThis.document = {
    setTimeout, clearTimeout,
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
    },
    removeEventListener(name, callback) { listeners.get(name).delete(callback); },
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.openTabsRemoveShortcut;
  });
  function emit(name, overrides) {
    for (const listener of listeners.get(name)) {
      listener({ code: 'ControlRight', isTrusted: true, ...overrides });
    }
  }
  const open = t.mock.fn();
  const first = installShortcut(open);
  emit('keydown');
  const remove = installShortcut(open);
  first();
  for (const event of ['keyup', 'blur', 'pagehide', 'visibilitychange', 'keydown']) {
    emit('keydown');
    t.mock.timers.tick(499);
    emit(event, event === 'keydown' ? { code: 'KeyC' } : {});
    emit('keydown', { repeat: true });
    t.mock.timers.tick(501);
  }
  emit('keydown', { isTrusted: false });
  emit('keydown', { code: 'ControlLeft' });
  t.mock.timers.tick(500);
  assert.equal(open.mock.callCount(), 0);
  emit('keydown');
  t.mock.timers.tick(499);
  assert.equal(open.mock.callCount(), 0);
  t.mock.timers.tick(1);
  emit('keydown', { repeat: true });
  t.mock.timers.tick(500);
  assert.equal(open.mock.callCount(), 1);
  emit('keyup');
  emit('keydown');
  remove();
  t.mock.timers.tick(500);
  assert.equal(open.mock.callCount(), 1);
});

test('a changed shortcut is validated and matches exactly', () => {
  const press = (code, keys = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...keys });
  const combo = shortcutFrom(press('KeyK', { altKey: true, shiftKey: true }));
  assert.equal(shortcutLabel(combo), 'Alt + Shift + K');
  assert.ok(matchesShortcut(combo, press('KeyK', { altKey: true, shiftKey: true })));
  assert.ok(!matchesShortcut(combo, press('KeyK', { altKey: true })));
  assert.ok(!matchesShortcut(combo, press('KeyK', { altKey: true, shiftKey: true, ctrlKey: true })));
  // Plain letters would break typing on every page.
  assert.equal(shortcutFrom(press('KeyK')), undefined);
  assert.equal(shortcutFrom(press('KeyK', { shiftKey: true })), undefined);
  const hold = shortcutFrom(press('AltRight', { altKey: true }));
  assert.equal(shortcutLabel(hold), 'Hold right Alt');
  assert.ok(matchesShortcut(hold, press('AltRight', { altKey: true })));
  assert.deepEqual(readShortcut(combo), combo);
  for (const bad of [undefined, 'x', { code: 'KeyA' }, { code: 7 }]) assert.deepEqual(readShortcut(bad), defaultShortcut);
});
