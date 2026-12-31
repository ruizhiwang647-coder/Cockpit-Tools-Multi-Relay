import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountInstanceNames, bindingAccountId, connectionHost, providerSaveScope, sameSwitchTarget } from './accountWorkflow';
import { buildCodexProviderGatewayBindId, type InstanceProfile } from '../../types/instance';

const running: InstanceProfile = {
  id: 'lab', name: 'Lab', userDataDir: 'local/lab', extraArgs: '', createdAt: 1, lastPid: 10,
  running: true, bindAccountId: buildCodexProviderGatewayBindId('dev'),
};

test('default follow-local and gateway bindings are resolved independently', () => {
  const local = { ...running, id: '__default__', isDefault: true, followLocalAccount: true };
  assert.equal(bindingAccountId(running, 'local-user'), 'dev');
  assert.equal(bindingAccountId(local, 'local-user'), 'local-user');
  assert.equal(bindingAccountId(local, null), null);
  assert.deepEqual([...accountInstanceNames([local, running], 'dev', 'Default')], [['dev', ['Default', 'Lab']]]);
});

test('changing process, binding, directory or destination invalidates a launch preview', () => {
  assert.equal(sameSwitchTarget(running, { ...running }), true);
  for (const change of [{ id: '__default__' }, { running: false }, { lastPid: 15 },
    { bindAccountId: 'dev' }, { userDataDir: 'other' }, { followLocalAccount: true }]) {
    assert.equal(sameSwitchTarget(running, { ...running, ...change }), false);
  }
  assert.equal(sameSwitchTarget(running, undefined), false);
  assert.equal(sameSwitchTarget(undefined, undefined), false);
});

test('connection summary never exposes userinfo, paths or query arguments', () => {
  assert.equal(connectionHost('https://a:b@example.org:9876/private?token=abc'), 'example.org:9876');
  assert.equal(connectionHost('file:///C:/private/credential'), '');
  assert.equal(connectionHost('bad URL'), '');
});

test('editing an account includes it once alongside other affected provider accounts', () => {
  assert.deepEqual(providerSaveScope(['a', 'b', 'b'], 'b'), ['b', 'a']);
  assert.deepEqual(providerSaveScope(['a'], 'b'), ['b', 'a']);
  assert.deepEqual(providerSaveScope([]), []);
});
