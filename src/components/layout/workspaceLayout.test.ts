import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveNavigation } from './workspaceLayout';
import {
  consumeCodexDestination, consumeProviderDestination, consumeRelayDestination, relaySearchIndex,
  selectCodexDestination, selectProviderDestination, selectRelayDestination,
} from './relayNavigation';
import { BUILTIN_RELAY_ID } from '../../utils/apiRelayProfiles';

test('the workspace is the default only when the user has not picked a legacy layout', () => {
  assert.equal(resolveNavigation('classic', null), 'rail');
  assert.equal(resolveNavigation('classic', 'rail'), 'rail');
  assert.equal(resolveNavigation('classic', 'on'), 'dock');
  assert.equal(resolveNavigation('classic', 'off'), 'classic');
  for (const saved of [null, 'rail', 'on', 'off']) {
    assert.equal(resolveNavigation('original', saved), 'original');
  }
});

test('quick navigation indexes public names and models without credentials or paths', () => {
  const key = { key: 'secret-token', createdAt: 1, lastUsedAt: 1 };
  const vault = {
    activeRelayId: 'site',
    relays: [{ id: 'site', name: 'Lab', baseUrl: 'https://private:pass@example.org/private?a=path',
      codex: { model: 'base-model', actorHeader: 'private-header' } }],
    keys: [
      { ...key, id: 'first', relayId: 'site', name: 'Day', defaultModel: 'custom-model' },
      { ...key, id: 'second', relayId: 'site', name: 'Night secret-token' },
      { ...key, id: 'old', name: 'Before' },
      { ...key, id: 'invalid', name: 'Missing', relayId: 'unknown' },
    ],
  };
  assert.deepEqual(relaySearchIndex(vault, 'Legacy'), [
    { relayId: 'site', label: 'Lab', note: 'example.org' },
    { relayId: BUILTIN_RELAY_ID, label: 'Legacy', note: '' },
    { relayId: 'site', keyId: 'first', label: 'Lab · Day', note: 'custom-model' },
    { relayId: 'site', keyId: 'second', label: 'Lab · •••', note: 'base-model' },
    { relayId: BUILTIN_RELAY_ID, keyId: 'old', label: 'Legacy · Before', note: '' },
  ]);
  const masked = relaySearchIndex(vault, 'Legacy', () => '***');
  assert.doesNotMatch(JSON.stringify(masked), /Lab|Day|Night|example\.org|Before/);
  assert.deepEqual(relaySearchIndex(undefined, 'Legacy'), []);
});

test('a pending location is consumed once and superseded by unrelated navigation', () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const events = new EventTarget();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: events });
  try {
    selectProviderDestination('https://example.org/v1');
    assert.equal(consumeCodexDestination(), 'providers');
    assert.equal(consumeProviderDestination(), 'https://example.org/v1');
    assert.equal(consumeProviderDestination(), null);
    selectRelayDestination({ relayId: 'relay', keyId: 'key' });
    assert.deepEqual(consumeRelayDestination(), { relayId: 'relay', keyId: 'key' });
    assert.equal(consumeRelayDestination(), null);
    selectProviderDestination('https://example.org/v1');
    selectRelayDestination({ relayId: 'relay' });
    assert.equal(consumeProviderDestination(), null);
    selectCodexDestination('sessions');
    assert.equal(consumeRelayDestination(), null);
    assert.equal(consumeCodexDestination(), 'sessions');
    assert.equal(consumeCodexDestination(), null);
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
