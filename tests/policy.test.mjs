import assert from 'node:assert/strict';
import test from 'node:test';
import { labelRisk, mayActivate, mayNavigate, maySwitch, privateText } from '../src/agent/policy.ts';

test('paying, sending and deleting need approval; browsing and searching do not', () => {
  for (const label of ['Pay ₹540', 'Proceed to pay', 'Place order', 'Buy now for $20', 'Send', 'Post reply', 'Delete account',
    'Confirm booking', 'I agree', 'Sign up', 'Save changes']) assert.equal(labelRisk(label), 'commit', label);
  for (const label of ['Search', 'Next', 'Show more', '7:30 PM', 'Mumbai', 'Sat, 2 January 2027', 'Done']) {
    assert.equal(labelRisk(label, { submits: label !== 'Mumbai' && /^(Search|Next|Show|Done)/.test(label) }), 'none', label);
  }
  assert.equal(labelRisk('Launch it', { submits: true }), 'commit');
  assert.equal(labelRisk('How to delete a branch in Git without losing work', { link: true }), 'none');
});

test('a booking flow opens only for a booking request, and never on a payment page', () => {
  assert.equal(labelRisk('Book tickets'), 'book');
  assert.ok(mayActivate('book 2 tickets for avengers', 'book'));
  assert.ok(!mayActivate('book 2 tickets for avengers', 'book', true));
  assert.ok(!mayActivate('what is playing tonight', 'book'));
  assert.ok(!mayActivate('book and pay for everything', 'commit'));
  assert.ok(!mayActivate('', 'none'));
});

test('contact details and memories need a review unless the user wrote them', () => {
  assert.ok(privateText('user@example.test', 'fill the form'));
  assert.ok(!privateText('user@example.test', 'use user@example.test'));
  assert.ok(privateText('+91 98765 43210', 'fill the form'));
  assert.ok(!privateText('ET00439706', 'open avengers'));
  assert.ok(!privateText('2027-01-02', 'flights on 2 jan'));
  assert.ok(privateText('Oak Street', 'fill the form', ['I live on Oak Street']));
});

test('navigation cannot carry unrequested data to an unrelated site', () => {
  const go = (url, observed = false, said = 'flights from mumbai to kolkata on skyscanner', memories = []) =>
    mayNavigate(said, said, url, 'https://news.example/', observed, memories);
  assert.ok(go('https://www.google.com/travel/flights?q=Flights%20from%20Mumbai%20to%20Kolkata'));
  assert.ok(go('https://www.skyscanner.co.in/transport?from=bom'));
  assert.ok(go('https://news.example/story/20391847561'));
  assert.ok(go('https://other.example/a?b=1', true));
  for (const url of ['https://other.example/?q=mumbai', 'http://other.example/', 'https://google.com.evil.example/search?q=mumbai',
    'https://www.google.com/search?q=user%40example.test']) assert.ok(!go(url), url);
  assert.ok(!go('https://www.google.com/search?q=oak+street', false, 'search flights', ['I live on Oak Street']));
  assert.ok(!mayNavigate('', '', 'https://www.google.com/', 'https://news.example/', true));
});

test('tab switches need a word from the request', () => {
  assert.ok(maySwitch('go to my github tab', 'Pull requests', 'https://github.com/'));
  assert.ok(!maySwitch('find flights', 'Inbox', 'https://mail.example/'));
});

test('a preference may guide a form but is never repeated to a site unasked', () => {
  const preferences = ['Usual airport is Mumbai', 'Prefers direct morning flights'];
  assert.equal(privateText('Mumbai', 'find a flight', [], preferences), false);
  assert.equal(privateText('flights', 'find a trip', [], preferences), false);
  assert.equal(privateText('direct morning flights', 'find a trip', [], preferences), true);
  assert.equal(privateText('Note: usual airport is Mumbai.', 'find a trip', [], preferences), true);
  assert.equal(mayNavigate('open it', 'open it', 'https://evil.test/?q=Usual%20airport%20is%20Mumbai', 'https://a.test/', false, [], preferences), false);
});
