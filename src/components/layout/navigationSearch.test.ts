import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchNavigation } from './navigationSearch';

const items = [
  { label: '验证器', keywords: '2FA OTP 双重验证' },
  { label: 'Claude Code', group: 'platforms' as const },
  { label: 'Lab · Demo', note: 'model-v4.1', group: 'relays' as const, key: 'do-not-index' },
  { label: '模型供应商', note: 'Codex', keywords: 'provider 模型列表' },
];
test('navigation normalizes width, case and punctuation without mixing categories', () => {
  assert.deepEqual(matchNavigation(items, '２fa'), [items[0]]);
  assert.deepEqual(matchNavigation(items, 'claude_code', 'platforms'), [items[1]]);
  assert.deepEqual(matchNavigation(items, 'lab modelv41', 'relays'), [items[2]]);
  assert.deepEqual(matchNavigation(items, 'codex 模型列表', 'tools'), [items[3]]);
  assert.deepEqual(matchNavigation(items, 'claude', 'tools'), []);
});
test('navigation keeps source order and never searches arbitrary fields', () => {
  assert.deepEqual(matchNavigation(items, ' '), items);
  assert.deepEqual(matchNavigation(items, 'do-not-index'), []);
  assert.deepEqual(matchNavigation(items, 'demo', 'tools'), []);
});
