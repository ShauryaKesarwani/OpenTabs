import assert from 'node:assert/strict';
import test from 'node:test';
import { formatSkill, parseSites, parseSkill, relevantSkills, starters } from '../src/skills/format.ts';

const installed = starters.map((item, index) => ({ ...item, id: String(index), enabled: true }));

test('a SKILL.md file survives a round trip, and plain text becomes a skill too', () => {
  for (const item of starters) assert.deepEqual(parseSkill(formatSkill(item)), item);
  assert.deepEqual(parseSkill('---\nname: weekly-shop\ndescription: >\n  Order the weekly\n  groceries\nmetadata:\n  sites: [www.shop.test, https://a.test/list/]\n---\n# Shop\nUse my list.'),
    { name: 'weekly-shop', description: 'Order the weekly groceries', sites: ['shop.test', 'a.test/list'], instructions: '# Shop\nUse my list.' });
  assert.equal(parseSkill('# Standup notes\nRead the board first.').name, 'Standup notes');
  assert.throws(() => parseSkill('---\nname: empty\n---\n'));
  assert.deepEqual(parseSites('javascript:alert(1), *.example.com not/a/site'), ['example.com']);
});

test('skills apply on their site or when the request is about them, and never when off', () => {
  const names = (goal, url) => relevantSkills(installed, goal, url).map(item => item.name);
  assert.deepEqual(names('find me a cheap flight to Kolkata'), ['Flights']);
  assert.deepEqual(names('try to book on bms', 'https://in.bookmyshow.com/x'), ['Films in India']);
  assert.deepEqual(names('what is the weather', 'https://www.google.com/search?q=a'), []);
  assert.deepEqual(names('sort these', 'https://www.google.com/travel/flights/search'), ['Flights']);
  assert.deepEqual(names('x', 'https://notbookmyshow.com/'), []);
  assert.deepEqual(relevantSkills(installed.map(item => ({ ...item, enabled: false })), 'flights'), []);
});
