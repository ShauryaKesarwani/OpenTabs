import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAction } from '../src/agent/tools.ts';
import { keyPresses, parseChord, writtenText } from '../src/protocol/keys.ts';

const keys = args => parseAction('press', JSON.stringify(args)).keys;
const sent = text => keyPresses(parseChord(text)).map(({ key, code, keyCode, shiftKey }) => [key, code, keyCode, shiftKey]);

test('one key, a sequence and keys held together are understood in the shapes models write', () => {
  assert.deepEqual(keys({ key: 'k' }), ['K']);
  assert.deepEqual(keys({ keys: 'K, L m' }), ['K', 'L', 'M']);
  assert.deepEqual(keys({ keys: ['up', ' ', 'esc', 'F5'] }), ['ArrowUp', 'Space', 'Escape', 'F5']);
  assert.deepEqual(keys({ key: 'Enter', ctrlKey: true, shiftKey: false }), ['Ctrl+Enter']);
  assert.deepEqual(keys({ key: 'n', modifiers: ['shift'] }), ['Shift+N']);
  assert.deepEqual(keys({ keys: ['ArrowUp+Space', '+', 'Ctrl++', ','] }), ['ArrowUp+Space', '+', 'Ctrl++', ',']);
  assert.throws(() => keys({ keys: ['K', 'L'], ctrl: true }), /inside keys/);
  assert.throws(() => keys({ key: 'hello' }), /is not a key/);
  assert.throws(() => keys({ keys: Array(21).fill('K') }));
  assert.throws(() => keys({}), /press: keys/);
});

test('keys carry the character, physical key and modifiers a page expects', () => {
  assert.deepEqual(sent('k'), [['k', 'KeyK', 75, false]]);
  assert.deepEqual(sent('Shift+N'), [['Shift', 'ShiftLeft', 16, true], ['N', 'KeyN', 78, true]]);
  assert.deepEqual(sent('?'), [['?', 'Slash', 191, true]]);
  assert.deepEqual(sent('Shift+.'), [['Shift', 'ShiftLeft', 16, true], ['>', 'Period', 190, true]]);
  assert.deepEqual(sent('5'), [['5', 'Digit5', 53, false]]);
  assert.deepEqual(sent('Space'), [[' ', 'Space', 32, false]]);
  assert.equal(writtenText(['A', '@', 'Enter', 'Ctrl+C', 'B'].map(parseChord)), 'a@b');
});
