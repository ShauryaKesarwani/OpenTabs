import assert from 'node:assert/strict';
import test from 'node:test';
import { quotes, resumeMode, resumeRequest, resumeText, wantsResumeText } from '../src/documents/resume.ts';

const fill = 'Can you fill this form on the website that we are on based on the resume information that you have gathered? As many lines as you can.';

test('only the noun shares resume text', () => {
  for (const text of [fill, 'Fill this from my resume', 'Can you now access my resume?', 'Use my CV', 'Apply with my saved resume and attach it']) {
    assert.ok(wantsResumeText(text), text);
  }
  for (const text of ['Resume the video', 'Pause it and resume the song', 'Pause and resume', 'Attach my saved resume', 'What is the weather?', 'Open my GitHub profile']) {
    assert.ok(!wantsResumeText(text), text);
  }
});

test('short follow-ups keep the resume request and new topics drop it', () => {
  for (const text of ['Great, go ahead and do it', 'yes', 'ok try again', 'My city is Mumbai', 'Now fill the rest']) {
    assert.match(resumeRequest(text, [fill, text]), /resume information/, text);
  }
  for (const text of ['What is the weather?', 'ok play some music', 'Open YouTube']) assert.equal(resumeRequest(text, [fill, text]), text);
  assert.equal(resumeRequest('yes', ['Play a song', 'yes']), 'yes');
});

test('one shared resume is complete; private, ambiguous and reviewed sources stay bounded', async () => {
  const doc = { id: 'a', name: 'Resume2026.pdf', share: true, hasText: true };
  const read = async id => id === 'plain' ? ['Education B.Tech Skills Python'] : id === 'trip' ? ['Flight to Rome'] : ['Asha Example asha@example.com', 'FastAPI'];
  const { memories, grant } = await resumeText([doc, { ...doc, id: 'trip', name: 'trip.pdf' }], read);
  assert.match(memories.join('\n'), /RESUME TEXT.*complete[\s\S]*chunk 1\] Asha Example asha@example.com[\s\S]*chunk 2\] FastAPI/);
  assert.doesNotMatch(memories.join('\n'), /Rome/);
  assert.ok(grant);
  assert.match((await resumeText([{ ...doc, id: 'plain', name: 'scan.pdf' }], read)).memories.join('\n'), /B\.Tech/);
  for (const records of [[{ ...doc, share: false }], [doc, { ...doc, id: 'b' }], [{ ...doc, id: 'trip', name: 'trip.pdf' }], []]) {
    const result = await resumeText(records, read);
    assert.equal(result.grant, undefined);
    assert.doesNotMatch(result.memories.join('\n'), /Asha|Rome|Resume2026/);
  }
  assert.equal((await resumeText([doc], async () => Array(50).fill('x'))).memories.length, 21);
  assert.equal(resumeMode(fill, [doc]), 'text');
  assert.equal(resumeMode(fill, [doc, { ...doc, USERINFO: [{}] }]), 'facts');
  assert.equal(resumeMode('What is the weather?', [doc]), undefined);
});

test('typed values are compared across passage breaks', () => {
  const memories = ['[Resume, chunk 1] Asha', '[Resume, chunk 2] Example +91 90000-00000'];
  assert.ok(quotes(memories, 'Asha Example') && quotes(memories, '+919000000000'));
  assert.ok(!quotes(memories, 'Someone Else') && !quotes(memories, '--'));
});
