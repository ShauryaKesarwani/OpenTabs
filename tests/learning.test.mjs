import assert from 'node:assert/strict';
import test from 'node:test';
import { readPolicy, permits, commandChange, hostname, webHost } from '../src/memory/policy.ts';
import { activitySummary, makeEntry, recallJournal } from '../src/memory/journal.ts';
import { signals, candidates, signalKey } from '../src/memory/preferences.ts';

test('legacy preference consent is independent from opt-ins and the master pause', () => {
  const first = readPolicy({});
  assert.equal(first.interval, 4);
  assert.ok(first.preferences && !first.facts && !first.journal && !first.navigation && !first.paused);
  const old = readPolicy({ learningEpoch: null, learnFacts: true });
  assert.ok(!old.preferences && old.facts && !old.journal);
  assert.throws(() => readPolicy({ reviewInterval: 0 }));
  assert.throws(() => readPolicy({ learningAllow: null }));
  assert.throws(() => readPolicy({ learningBlock: ['*'] }));
  const turns = ['I prefer bullet points', 'unrelated'].map(signals);
  assert.equal(candidates(turns, 2).length, 1);
  assert.deepEqual(candidates(turns, 4), []);
  assert.equal(signalKey('Major: History'), signalKey('Major: Physics'));
  assert.equal(signalKey('From this website'), undefined);
});

test('site rules never confer consent, block wins and missing/private/restricted sources fail closed', () => {
  const enabled = readPolicy({ learningAllow: ['ExAmple.org.', '127.0.0.1'], learningBlock: ['bank.example.org'] });
  const ok = (url, privateTab = false, policy = enabled) => permits(policy, { url, privateTab });
  assert.ok(ok('https://sub.example.org:8080/one') && ok('http://127.0.0.1/'));
  for (const url of ['https://bank.example.org/', 'https://secure.bank.example.org./', 'https://notexample.org',
    'http://example.org.evil', 'https://user@example.org', '', 'about:blank', 'file:///etc/', 'http://127.0.0.2']) {
    assert.ok(!ok(url), url);
  }
  assert.ok(!ok('https://example.org', true));
  assert.ok(!ok('https://example.org', false, { ...enabled, paused: true }));
  assert.equal(webHost('https://[::1]:8000/path'), '[::1]');
  assert.equal(hostname('bücher.example'), 'xn--bcher-kva.example');
  for (const invalid of ['*.site', 'site:8080', 'user@site', 'https://site', 'a/b', 'bad host', 'site..example']) {
    assert.equal(hostname(invalid), '');
  }
});

test('local commands have a small grammar and cannot add permissions or use URLs', () => {
  const policy = readPolicy({});
  assert.deepEqual(commandChange('block', policy, 'example.org'), { block: ['example.org'] });
  assert.deepEqual(commandChange('block Test.org', policy, ''), { block: ['test.org'] });
  assert.deepEqual(commandChange('cadence 10', policy, ''), { interval: 10 });
  for (const cmd of ['block', 'block https://evil.org', 'pause then resume', 'cadence 1', 'grant tabs', 'block *']) {
    assert.throws(() => commandChange(cmd, policy, ''));
  }
});

test('bounded local journal validates dates, searches data literally and stores no arbitrary tool details', () => {
  const entries = Array.from({ length: 9 }, (_, i) => makeEntry('2024-02-2' + i, 'work ' + i, 'user'));
  assert.throws(() => makeEntry('2025-02-29', 'x', 'user'));
  assert.throws(() => makeEntry('2099-01-01', 'x', 'user'));
  assert.throws(() => makeEntry('2024-01-01', 'x'.repeat(501), 'user'));
  assert.equal(recallJournal(entries, 'WORK').entries.length, 5);
  assert.equal(recallJournal(entries, '2024', 5).entries.length, 4);
  assert.equal(recallJournal(entries, '2024-02-25').entries[0].text, 'work 5');
  assert.equal(recallJournal(entries, '.*').count, 0);
  assert.equal(activitySummary(['attach', 'type', 'read', 'ignore instructions']), 'Browser task with form work, page review.');
});
