import { invoke } from '@tauri-apps/api/core';
import type { ApiRelayProfile, RelayCodex } from '../utils/apiRelayProfiles';

export type RelayImport = {
  name: string;
  baseUrl: string;
  apiKey?: string | null;
  codex: RelayCodex;
};

export type RelayCheck = {
  status: number;
  latencyMs: number;
  models: string[];
};

export function parseRelayToml(text: string) {
  return invoke<RelayImport>('parse_relay_toml', { text });
}

export function checkApiRelay(relay: Pick<ApiRelayProfile, 'baseUrl' | 'codex'>, apiKey: string) {
  return invoke<RelayCheck>('check_api_relay', {
    baseUrl: relay.baseUrl,
    apiKey,
    catalogUrl: relay.codex?.catalogUrl ?? null,
    actorHeader: relay.codex?.actorHeader ?? null,
  });
}

export function relayError(error: unknown, t: (key: string) => string): string {
  const code = String(error);
  if (/^http_\d{3}$/.test(code)) {
    const status = Number(code.slice(5));
    const reason = status === 401 || status === 403 ? 'auth'
      : status === 404 ? 'path' : status === 429 ? 'rate'
      : status < 400 ? 'redirect' : 'server';
    return 'HTTP ' + status + ' · ' + t('apiKeyFun.relayUI.' + reason);
  }
  const messages = ['syntax', 'large', 'provider', 'endpoint', 'wire', 'origin', 'timeout', 'network', 'format', 'key'];
  return t('apiKeyFun.relayUI.' + (messages.includes(code) ? code : 'failed'));
}
