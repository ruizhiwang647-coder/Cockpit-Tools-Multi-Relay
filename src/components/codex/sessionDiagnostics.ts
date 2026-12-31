import type {
  CodexSessionRecord,
  CodexSessionVisibilityRepairRequestOptions,
  CodexSessionVisibilityRepairSummary,
} from '../../types/codex';

export function singleInstancePreview(id: string): CodexSessionVisibilityRepairRequestOptions {
  // Empty selection means "all instances" to the repair backend.
  if (!id.trim()) throw new Error('No instance selected');
  return { dryRun: true, mode: 'quick', targetInstanceId: id, repairInstanceIds: [id] };
}

export function readVisibilityFindings(summary: CodexSessionVisibilityRepairSummary, id: string) {
  const item = summary.items.find(entry => entry.instanceId === id);
  if (!item) return null;
  return {
    changes: Boolean(item.changedRolloutFileCount || item.updatedSqliteRowCount ||
      item.updatedSqliteTimestampRowCount || item.addedSessionIndexEntryCount ||
      item.updatedSessionIndexEntryCount || item.insertedCatalogRowCount ||
      item.removedCatalogRowCount || item.updatedGlobalStateEntryCount),
    partial: Boolean(item.skippedRolloutFileCount || item.skippedSqliteFile || item.metadataRebuildFailed),
  };
}

export function describeSessionCopy(rows: CodexSessionRecord[], targetId: string) {
  const sources = new Map<string, string>();
  const ids: string[] = [];
  let existing = 0;
  let unavailable = 0;
  for (const row of rows) {
    if (row.locations.some(loc => loc.instanceId === targetId)) {
      existing++;
      continue;
    }
    if (!row.locations.length) {
      unavailable++;
      continue;
    }
    ids.push(row.sessionId);
    for (const location of row.locations) sources.set(location.instanceId, location.instanceName);
  }
  return { existing, pending: ids.length, unavailable, ids, sources };
}
