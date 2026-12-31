import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CodexSessionRecord, CodexSessionVisibilityRepairSummary } from '../../types/codex';
import { describeSessionCopy, readVisibilityFindings, singleInstancePreview } from './sessionDiagnostics';

test('session diagnostic only requests a read-only preview for the named instance', () => {
  assert.throws(() => singleInstancePreview(' '));
  assert.deepEqual(singleInstancePreview('school'), {
    dryRun: true, mode: 'quick', targetInstanceId: 'school', repairInstanceIds: ['school'],
  });
});

test('session diagnostic distinguishes missing results, skipped checks and proposed changes', () => {
  const summary = { items: [
    { instanceId: 'a', addedSessionIndexEntryCount: 2 },
    { instanceId: 'b', skippedSqliteFile: true },
    { instanceId: 'c', skippedSqliteFile: false },
  ] } as unknown as CodexSessionVisibilityRepairSummary;
  assert.deepEqual(readVisibilityFindings(summary, 'a'), { changes: true, partial: false });
  assert.deepEqual(readVisibilityFindings(summary, 'b'), { changes: false, partial: true });
  assert.deepEqual(readVisibilityFindings(summary, 'c'), { changes: false, partial: false });
  assert.equal(readVisibilityFindings(summary, 'other'), null);
});

test('copy preview excludes existing conversations and deduplicates source instances', () => {
  const row = (...ids: string[]): CodexSessionRecord => ({
    sessionId: ids.join(':'), title: 'Example', cwd: 'test', locationCount: ids.length,
    locations: ids.map(instanceId => ({ instanceName: instanceId, instanceId, running: false })),
  });
  const preview = describeSessionCopy([row('a', 'b'), row('a'), row('b', 'c')], 'c');
  assert.equal(preview.existing, 1);
  assert.equal(preview.pending, 2);
  assert.deepEqual([...preview.sources.keys()], ['a', 'b']);
  assert.equal(describeSessionCopy([row('a')], 'a').pending, 0);
});


test('only pending session IDs reach the copy request, and missing sources block it', () => {
  const selected = [
    { sessionId: 'old', locations: [{ instanceId: 'b' }] },
    { sessionId: 'new', locations: [{ instanceId: 'a' }] },
    { sessionId: 'unknown', locations: [] },
  ] as CodexSessionRecord[];
  const preview = describeSessionCopy(selected, 'b');
  assert.deepEqual(preview.ids, ['new']);
  assert.equal(preview.unavailable, 1);
  assert.equal(preview.existing, 1);
});
