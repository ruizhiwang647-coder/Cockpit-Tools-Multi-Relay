import type { ApiKeyFunVaultData } from '../../services/apiKeyFunVault';
import { BUILTIN_RELAY_ID, hasLegacyRelay } from '../../utils/apiRelayProfiles';

interface RelayDestination {
  relayId: string;
  keyId?: string;
}

export type CodexDestination = 'overview' | 'sessions' | 'instances' | 'providers' | 'wakeup';

// Pages can be lazy-loaded. Keep exactly one ephemeral request until a mounted
// destination consumes it, never credentials or a durable navigation command.
let relayRequest: RelayDestination | null = null;
let codexRequest: CodexDestination | null = null;
let providerRequest: string | null = null;

export function selectRelayDestination(target: RelayDestination) {
  codexRequest = null;
  providerRequest = null;
  relayRequest = { relayId: target.relayId, keyId: target.keyId };
  window.dispatchEvent(new Event('cockpit-relay-navigate'));
}

export function consumeRelayDestination() {
  const request = relayRequest;
  relayRequest = null;
  return request;
}

export function selectCodexDestination(tab: CodexDestination) {
  relayRequest = null;
  providerRequest = null;
  codexRequest = tab;
  window.dispatchEvent(new CustomEvent('codex:open-builtin-page', { detail: tab }));
}

export function consumeCodexDestination() {
  const request = codexRequest;
  codexRequest = null;
  return request;
}

export function selectProviderDestination(baseUrl: string) {
  selectCodexDestination('providers');
  // The editor may already be mounted, or may mount after the page changes.
  // Keep the URL out of event payloads and the quick navigation search index.
  providerRequest = baseUrl;
  window.dispatchEvent(new Event('cockpit:provider-focus'));
}

export function consumeProviderDestination() {
  const request = providerRequest;
  providerRequest = null;
  return request;
}

export type RelaySearchItem = RelayDestination & { label: string; note: string };

// Only expose names, public hostnames and model preferences to Ctrl K.
// Exclude headers, URL paths, tokens and the secret itself from the index.
export function relaySearchIndex(
  vault: ApiKeyFunVaultData | undefined,
  legacyLabel: string,
  mask: (text: string) => string = text => text,
): RelaySearchItem[] {
  if (!vault) return [];
  // Imported aliases can contain a pasted credential. Never index it as a label.
  const secrets = vault.keys.map(item => item.key.trim()).filter(Boolean);
  const safe = (value: string) => /sk-[\w-]{12,}/i.test(value) || secrets.some(secret => value.includes(secret)) ? '' : value;
  const relays = vault.relays.map(({ id, name, baseUrl, codex }) => {
    let host = '';
    try { host = new URL(baseUrl).hostname; } catch { /* editable legacy entry */ }
    return { id, name: mask(safe(name)) || '•••', host: mask(safe(host)), model: safe(codex?.model || '') };
  });
  if (hasLegacyRelay(vault.keys)) relays.push({ id: BUILTIN_RELAY_ID, name: legacyLabel, host: '', model: '' });
  const byRelay = new Map(relays.map(relay => [relay.id, relay]));
  const result: RelaySearchItem[] = relays.map(relay => ({
    relayId: relay.id,
    label: relay.name,
    note: relay.host,
  }));
  for (const { relayId = BUILTIN_RELAY_ID, id, name, defaultModel } of vault.keys) {
    const relay = byRelay.get(relayId);
    if (relay) result.push({
      relayId, keyId: id, label: relay.name + ' · ' + (mask(safe(name)) || '•••'),
      note: safe(defaultModel || relay.model),
    });
  }
  return result;
}
