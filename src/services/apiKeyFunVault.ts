import { invoke, isTauri } from '@tauri-apps/api/core';
import type { ApiRelayProfile } from '../utils/apiRelayProfiles';

export type ManagedApiKey = {
  id: string;
  key: string;
  relayId?: string;
  name: string;
  createdAt: number;
  lastUsedAt: number;
  defaultModel?: string;
  lastStatus?: 'ok' | 'bad' | 'unknown';
  lastRemaining?: string;
  addedToCodexAt?: number;
  codexProviderName?: string;
  addedToClaudeAt?: number;
  claudeAccountName?: string;
};

export interface ApiKeyFunVaultData {
  keys: ManagedApiKey[];
  relays: ApiRelayProfile[];
  activeRelayId: string | null;
}

interface VaultSnapshot extends ApiKeyFunVaultData {
  version: number;
  revision: number;
}

const LEGACY_KEY = 'apikey_fun_managed_keys';

let current: VaultSnapshot | undefined;
let initialization: Promise<VaultSnapshot> | undefined;
let restoration: Promise<void> | undefined;
let writes: Promise<unknown> = Promise.resolve();
const listeners = new Set<(data: ApiKeyFunVaultData | undefined) => void>();

function publish(snapshot: VaultSnapshot | undefined) {
  current = snapshot;
  listeners.forEach(listener => listener(snapshot));
}

export function subscribeApiKeyFunVault(listener: (data: ApiKeyFunVaultData | undefined) => void) {
  listeners.add(listener);
  listener(current);
  return () => { listeners.delete(listener); };
}

async function readLegacyKeys(): Promise<ManagedApiKey[]> {
  const raw = localStorage.getItem(LEGACY_KEY);
  const parsed: unknown = raw !== null ? JSON.parse(raw)
    : globalThis.location?.origin === 'http://localhost:5173'
      ? await invoke<unknown[] | null>('read_legacy_webkit_vault', { vault: 'apikeyfun' }) ?? []
      : [];
  if (!Array.isArray(parsed)) throw new Error('apikey_fun_vault_legacy_invalid');
  const keys = parsed.filter((item): item is ManagedApiKey => (
    typeof item?.id === 'string' &&
    typeof item?.key === 'string' &&
    typeof item?.name === 'string' &&
    Number.isSafeInteger(item?.createdAt) && item.createdAt >= 0 &&
    Number.isSafeInteger(item?.lastUsedAt) && item.lastUsedAt >= 0
  ));
  if (parsed.length && !keys.length) throw new Error('apikey_fun_vault_legacy_invalid');
  return keys.map(({ relayId: _relayId, ...key }) => key);
}

export function requiresApiKeyFunRecovery(error: unknown): boolean {
  return String(error).includes('apikey_fun_vault_checkpoint_required');
}

function loadVault() {
  return invoke<VaultSnapshot | null>('load_apikey_fun_vault').catch(error => {
    if (requiresApiKeyFunRecovery(error)) publish(undefined);
    throw error;
  });
}

function writeVault(expectedRevision: number | null, data: ApiKeyFunVaultData) {
  const { keys, relays, activeRelayId } = data;
  return invoke<VaultSnapshot>('write_apikey_fun_vault', {
    expectedRevision,
    data: { keys, relays, activeRelayId },
  });
}

async function initialize() {
  if (current) return current;
  if (initialization) return initialization;
  initialization = (async () => {
    let snapshot = await loadVault();
    if (!snapshot) {
      const legacy = await readLegacyKeys();
      // The Rust command initializes only if the vault is still absent.
      snapshot = await writeVault(null, { keys: legacy, relays: [], activeRelayId: null });
    } else {
      void invoke('schedule_apikey_fun_recovery_checkpoint')
        .catch(error => console.warn('[APIKEY.FUN] Could not schedule a protected backup', error));
    }
    publish(snapshot);
    return snapshot;
  })();
  try {
    return await initialization;
  } finally {
    initialization = undefined;
  }
}

export async function initializeApiKeyFunVault(): Promise<void> {
  if (isTauri()) await initialize();
}

export function restoreApiKeyFunVault(): Promise<void> {
  if (restoration) return restoration;
  restoration = writes.then(async () => {
    const snapshot = await invoke<VaultSnapshot>('restore_apikey_fun_vault');
    publish(snapshot);
  }).finally(() => { restoration = undefined; });
  writes = restoration.catch(() => undefined);
  return restoration;
}

export function exportLegacyApiKeyFunVault(path: string): Promise<void> {
  return invoke('export_legacy_apikey_fun_vault', { path });
}

export function updateApiKeyFunVault(
  update: (data: ApiKeyFunVaultData) => ApiKeyFunVaultData,
): Promise<void> {
  const pending = writes.then(async () => {
    await initialize();
    const before = await loadVault();
    if (!before) throw new Error('apikey_fun_vault_missing');
    const next = update(before);
    if (next === before) return;
    publish(await writeVault(before.revision, next));
  });
  writes = pending.catch(() => undefined);
  return pending;
}
