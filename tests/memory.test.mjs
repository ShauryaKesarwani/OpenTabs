import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemory, reviseMemory, selectMemories } from '../src/memory/records.ts';

test('explicit notes default to private and preserve provenance across corrections', () => {
  assert.throws(() => createMemory('  '));
  assert.throws(() => createMemory('a'.repeat(501)));
  const note = createMemory('  morning flights  ');
  assert.equal(note.text, 'morning flights');
  assert.deepEqual(selectMemories([note], 'flights'), []);
  const shared = reviseMemory(note, note.text, true);
  assert.deepEqual(selectMemories([shared], 'FLIGHTS?'), ['morning flights']);
  const edited = reviseMemory(shared, 'evening flights', false);
  assert.equal(edited.source, 'user-command');
  assert.equal(edited.createdAt, note.createdAt);
  assert.equal(edited.id, note.id);
  assert.deepEqual(selectMemories([edited], 'flights'), []);
  assert.ok(!JSON.stringify(edited).includes('morning'));
});

test('only explicit chat grants with matching words qualify, strongest matches first', () => {
  const notes = ['train', 'bus', 'car', 'rail train'].map((text) => ({
    ...createMemory(text), scope: 'chat',
  }));
  const records = [...notes, createMemory('rail train bus car'),
    { ...notes[0], scope: 'unknown' }, { ...notes[0], source: 'page' }];
  assert.deepEqual(selectMemories(records, 'What about training?'), []);
  assert.deepEqual(selectMemories(records, 'train').sort(), ['rail train', 'train']);
  const result = selectMemories(records, 'car, bus, train or rail?');
  assert.equal(result.length, 3);
  assert.equal(result[0], 'rail train');
});
