import test from 'node:test';
import assert from 'node:assert/strict';
import { openAI, openCode, accountIssue, outputLimit } from '../src/providers/accounts.ts';
import { providerFetch } from '../src/providers/openai-http.ts';
import { BudgetError, reserveTokens } from '../src/providers/budget.ts';
import { resumedContext } from '../src/agent/continuation.ts';

test('agent reserves retry and completion tokens across handoffs', () => {
  let used = 0;
  for (let i = 0; i < 4; i++) {
    const next = reserveTokens(used, 'x'.repeat(87000));
    assert.equal(next.output, 2048);
    used = next.used;
  }
  const context = resumedContext({ reservedTokens: used });
  assert.throws(() => reserveTokens(context.reservedTokens, 'x'.repeat(87000)), BudgetError);
  assert.throws(() => reserveTokens(0, 'a'.repeat(100000)), BudgetError);
  assert.throws(() => reserveTokens(0, 'image', 4096, 'image'), BudgetError);
  assert.equal(reserveTokens(0, 'abc', 512).output, 511);
  assert.deepEqual(outputLimit(openAI, 512), { max_completion_tokens: 512 });
  assert.deepEqual(outputLimit(openCode, 512), { max_tokens: 512 });
});

for (const baseUrl of [openAI, openCode]) {
  test('mock API access and rejection for ' + baseUrl, async t => {
    assert.match(accountIssue(baseUrl, ''), /API key/);
    const apiKey = 'mock-only';
    assert.equal(accountIssue(baseUrl, apiKey), undefined);
    let status = 200;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(url, baseUrl + '/chat/completions');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.get('Authorization'), 'Bearer ' + apiKey);
      return new Response(null, { status });
    });
    for (status of [200, 401, 403]) {
      const response = await providerFetch({ baseUrl, apiKey }, 'chat/completions', { method: 'POST' });
      const error = accountIssue(baseUrl, apiKey, response.status);
      if (status === 200) assert.equal(error, undefined);
      else {
        assert.match(error, status === 401 ? /rejected/ : /denied/);
        assert.ok(!error.includes(apiKey));
      }
    }
  });
}
