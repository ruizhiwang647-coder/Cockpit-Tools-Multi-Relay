import assert from 'node:assert/strict';
import test from 'node:test';
import {
  belongsToRelay, BUILTIN_RELAY_ID, normalizeRelayEndpoint, type ApiRelayProfile,
} from './apiRelayProfiles';
import { buildApiKeyFunClientPreview, resolveApiKeyFunFamily } from './apikeyFunClientConfigs';

const relay: ApiRelayProfile = {
  id: 'custom',
  name: 'My relay',
  baseUrl: 'https://relay.example/openai/v1',
  anthropicBaseUrl: 'https://relay.example/anthropic',
  geminiBaseUrl: 'https://relay.example/google',
};

test('legacy keys belong to the built-in relay and identical keys can be scoped independently', () => {
  const legacyKey = { key: 'test-key', relayId: undefined };
  const customKey = { ...legacyKey, relayId: relay.id };
  assert.ok(belongsToRelay(legacyKey, BUILTIN_RELAY_ID));
  assert.ok(!belongsToRelay(legacyKey, relay.id));
  assert.ok(belongsToRelay(customKey, relay.id));
  assert.ok(!belongsToRelay(customKey, BUILTIN_RELAY_ID));
});

test('relay endpoints keep meaningful paths and exclude ambiguous URL components', () => {
  assert.equal(normalizeRelayEndpoint(' http://localhost:3000/api/v1/// '), 'http://localhost:3000/api/v1');
  for (const input of ['relay.example', 'https://user@relay.example', 'https://relay.example/path?', 'https://relay.example/#', 'ftp://relay.example']) {
    assert.throws(() => normalizeRelayEndpoint(input));
  }
});

test('custom relay previews use only that relay’s protocol endpoints', () => {
  const family = resolveApiKeyFunFamily(['gpt-5.6-sol']);
  assert.ok(family);
  const input = { family, relay, model: 'gpt-5.6-sol', apiKey: 'test-key', platform: 'linux' } as const;
  const codex = buildApiKeyFunClientPreview({ ...input, client: 'codex_app' })?.blocks[0].text;
  assert.match(codex ?? '', /base_url = "https:\/\/relay\.example\/openai\/v1"/);
  assert.match(codex ?? '', /supports_websockets = false/);
  assert.doesNotMatch(codex ?? '', /apikey\.fan|x-openai-actor-authorization/);

  const claude = buildApiKeyFunClientPreview({ ...input, client: 'claude_code' })?.blocks[0].text;
  assert.equal(JSON.parse(claude ?? '{}').env.ANTHROPIC_BASE_URL, relay.anthropicBaseUrl);
  const gemini = buildApiKeyFunClientPreview({ ...input, client: 'gemini_cli' })?.blocks[0].text;
  assert.match(gemini ?? '', /GOOGLE_GEMINI_BASE_URL="https:\/\/relay\.example\/google"/);
  assert.equal(buildApiKeyFunClientPreview({
    ...input, client: 'gemini_cli', relay: { ...relay, geminiBaseUrl: undefined },
  }), null);
  assert.equal(buildApiKeyFunClientPreview({
    ...input, client: 'claude_desktop', relay: { ...relay, anthropicBaseUrl: undefined },
  }), null);
  assert.match(buildApiKeyFunClientPreview({
    ...input, client: 'codex_app', relay: undefined,
  })?.blocks[0].text ?? '', /x-openai-actor-authorization/);
});
