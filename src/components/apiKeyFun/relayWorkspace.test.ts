import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ApiKeyFunVaultData } from '../../services/apiKeyFunVault';
import { buildCodexProviderGatewayBindId } from '../../types/instance';
import { boundAccountId, maskedSuffix, matchingSites, mergeRelay, relayVision } from './relayWorkspace';

test('only a direct or gateway binding confirmed by the current account is active', () => {
  const active = { id:'active' };
  assert.equal(boundAccountId(undefined, active), null);
  assert.equal(boundAccountId({bindAccountId:null}, active), null);
  assert.equal(boundAccountId({bindAccountId:'other'}, active), null);
  assert.equal(boundAccountId({bindAccountId:'active'}, null), null);
  assert.equal(boundAccountId({bindAccountId:'active'}, active), 'active');
  assert.equal(boundAccountId({bindAccountId:buildCodexProviderGatewayBindId('active')}, active), 'active');
});

test('vision comes only from declared capability and configured gateway routing', () => {
  const account = { api_model_vision_support:{ Vision:true, Text:false }, api_vision_routing_model:'Vision' };
  assert.deepEqual(relayVision(undefined,'Vision',true), {kind:'unknown'});
  assert.deepEqual(relayVision(account,'vision',true), {kind:'enabled'});
  assert.deepEqual(relayVision(account,'text',true), {kind:'route',route:'Vision'});
  assert.deepEqual(relayVision(account,'Text',false), {kind:'disabled'});
  assert.deepEqual(relayVision(account,'other',false), {kind:'unknown'});
  assert.equal(maskedSuffix('1234'),'••••');
  assert.equal(maskedSuffix('1234567890'),'··7890');
});

const vault: ApiKeyFunVaultData = {
  keys:[{ name:'One', key:'old', relayId:'site', id:'key', lastUsedAt:1, createdAt:1 }],
  activeRelayId:'site',
  relays:[{name:'Existing', id:'site', baseUrl:'https://example.org/v1',
    usageType:'new_api', codex:{model:'a', wireApi:'responses'}}],
};
const incoming = {name:'New', id:'next', baseUrl:'https://EXAMPLE.ORG:443/v1/', codex:{model:'b'}};

test('duplicate import requires a choice and a current destination', () => {
  assert.equal(matchingSites(vault.relays, incoming.baseUrl).length,1);
  assert.equal(matchingSites(vault.relays, 'https://example.org/v2').length,0);
  assert.throws(() => mergeRelay(vault,incoming,'new'), /relay_duplicate/);
  assert.throws(() => mergeRelay(vault,incoming,'new','key','gone'), /relay_changed/);
  assert.throws(() => mergeRelay(vault,incoming,'old','key','site'), /duplicate_key/);
  assert.throws(() => mergeRelay(vault,incoming,'','key','site'), /key/);
});

test('adding a credential preserves site settings and all prior credentials', () => {
  const added = mergeRelay(vault,incoming,'new','key','site');
  assert.deepEqual(added.relays,vault.relays);
  assert.equal(added.keys[0].defaultModel,'b');
  assert.equal(added.keys[0].relayId,'site');
  assert.deepEqual(added.keys.slice(1),vault.keys);
  const updated = mergeRelay(vault,incoming,'old','update','site');
  assert.deepEqual(updated.keys,vault.keys);
  assert.equal(updated.relays[0].usageType,'new_api');
  assert.equal(updated.relays[0].codex?.wireApi,'responses');
  assert.equal(updated.relays[0].codex?.model,'b');
  const separate = mergeRelay(vault,incoming,'new','create');
  assert.equal(separate.relays.length,2);
  assert.equal(separate.activeRelayId,'next');
  assert.equal(separate.keys[0].relayId,'next');
});
