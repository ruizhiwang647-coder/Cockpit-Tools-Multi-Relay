import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesRelayKey, relayKeyCatalog } from './relayKeySelection';

test('a relay fallback never adds models missing from the verified key catalog', () => {
  const models = ['a', 'b'];
  assert.deepEqual(relayKeyCatalog(models, 'B', true), ['b', 'a']);
  assert.deepEqual(relayKeyCatalog(models, 'c', true), ['a', 'b']);
  assert.deepEqual(relayKeyCatalog([], 'a', true), []);
  assert.deepEqual(relayKeyCatalog(models, 'a', false), []);
  assert.deepEqual(models, ['a', 'b']);
});

test('a saved key can only activate its own API account and endpoint', () => {
  const url = 'https://example.org/provider/v1';
  const a = { auth_mode: 'apikey', api_base_url: url + '/', openai_api_key: 'sample' };
  assert.equal(matchesRelayKey(a, url, 'sample'), true);
  assert.equal(matchesRelayKey(a, url, 'another'), false);
  assert.equal(matchesRelayKey(a, url + '/alt', 'sample'), false);
  assert.equal(matchesRelayKey(a, 'https://other.example/v1', 'sample'), false);
  assert.equal(matchesRelayKey({ ...a, auth_mode: 'chatgpt' }, url, 'sample'), false);
  assert.equal(matchesRelayKey(null, url, 'sample'), false);
});
