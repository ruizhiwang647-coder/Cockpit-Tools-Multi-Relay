import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRelayRelease } from '../src/utils/multiRelayRelease';

test('release comparison is numeric and preserves the exact GitHub tag', () => {
  assert.deepEqual(compareRelayRelease('v1.10.0', '1.9.99'), {
    tag: 'v1.10.0', version: '1.10.0', state: 'available',
  });
  assert.equal(compareRelayRelease('2.0.0', '1.10.42').state, 'available');
  assert.equal(compareRelayRelease('1.5.19', '1.5.18').state, 'available');
});
test('an unpublished local build never prompts for a downgrade', () => {
  assert.equal(compareRelayRelease('v1.5.13', '1.5.18').state, 'ahead');
  assert.equal(compareRelayRelease('1.5.18', 'v1.5.18').state, 'current');
});
test('invalid, preview and path-like tags cannot become update links', () => {
  for (const tag of ['v2.0.0-rc.1','v1.0','2.0.0/../../','v9.0.0?x','https://example.org','v01.2.3','1.2.3\n']) {
    assert.throws(() => compareRelayRelease(tag, '1.5.18'));
  }
});
