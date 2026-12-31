import assert from 'node:assert/strict';
import test from 'node:test';
import { bindingSummary } from './bindingSummary';
import { buildCodexProviderGatewayBindId, CODEX_API_SERVICE_BIND_ID } from '../types/instance';

const account = {
  id:'current', auth_mode:'apikey', api_base_url:'https://test.example/v1/',
  openai_api_key:'demo-placeholder', api_startup_model:'model-x', email:'demo@example.test',
  api_provider_name:'Example',
};
const profile = { isDefault:true, running:false, bindAccountId:'current' };
const key = {id:'a', key:'demo-placeholder', name:'Daily', relayId:'test', createdAt:1, lastUsedAt:1};
const vault = {
  activeRelayId:'other',
  relays:[{id:'test', name:'Test', baseUrl:'https://test.example/v1'},
    {id:'other', name:'Alternative', baseUrl:'https://other.example/v1'}],
  keys:[{...key,id:'b',key:'other',name:'Backup'}, {...key, id:'c',relayId:'other'}, key],
};

test('a selected relay, matching key on a different endpoint, or more recent key cannot substitute for the bound identity', () => {
  assert.deepEqual(bindingSummary([profile], account, vault), {
    state:'verified',running:false,isApi:true,label:'Test',keyLabel:'Daily',model:'model-x',
  });
  assert.equal(bindingSummary([profile], account, {...vault, keys:[key, key]}).keyLabel, undefined);
  assert.equal(bindingSummary([profile], {...account,api_startup_model:undefined}, vault).model, undefined);
});

test('only the default instance can verify a direct or gateway binding', () => {
  assert.equal(bindingSummary([{...profile,isDefault:false}],account).state,'unavailable');
  assert.equal(bindingSummary([profile],null).state,'different');
  for (const [id,state] of [['','unbound'], ['other','different'], [CODEX_API_SERVICE_BIND_ID,'service'],
      [buildCodexProviderGatewayBindId(account.id),'verified'], [buildCodexProviderGatewayBindId('other'),'different']]) {
    assert.equal(bindingSummary([{...profile,bindAccountId:id}],account).state,state);
  }
});

test('display summary never returns the credential, even in an alias or startup model', () => {
  const value = bindingSummary([profile], {...account,api_startup_model:account.openai_api_key},
    {...vault,keys:[{...key,name:'test ' + account.openai_api_key}]});
  assert.ok(!JSON.stringify(value).includes(account.openai_api_key));
  assert.equal(value.keyLabel, undefined);
  assert.equal(bindingSummary([profile], {...account,auth_mode:'oauth'}).isApi,false);
});
