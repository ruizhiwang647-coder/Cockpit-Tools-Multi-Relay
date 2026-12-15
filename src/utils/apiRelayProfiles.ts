import type { ModelProviderUsageIntegrationType } from '../services/modelProviderUsageService';

export const BUILTIN_RELAY_ID = 'apikey-fun';

export interface RelayCodex {
  model?: string | null;
  reviewModel?: string | null;
  catalogUrl?: string | null;
  wireApi?: string | null;
  actorHeader?: string | null;
  requiresOpenaiAuth?: boolean | null;
  apiKeyModelDiscovery?: boolean | null;
  imageGeneration?: boolean | null;
  goals?: boolean | null;
}

export function hasLegacyRelay(keys: { relayId?: string }[]) {
  return keys.some(key => belongsToRelay(key, BUILTIN_RELAY_ID));
}

export interface ApiRelayProfile {
  codex?: RelayCodex;
  id: string;
  name: string;
  baseUrl: string;
  anthropicBaseUrl?: string;
  geminiBaseUrl?: string;
  usageType?: ModelProviderUsageIntegrationType;
}

export function normalizeRelayEndpoint(value: string): string {
  const input = value.trim();
  if (!/^https?:\/\/[^/]/i.test(input) || /[\\?#\s]/.test(input)) {
    throw new Error('invalid_relay_endpoint');
  }
  const url = new URL(input);
  if (url.username || url.password) throw new Error('invalid_relay_endpoint');
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export function belongsToRelay(key: { relayId?: string }, relayId: string): boolean {
  return (key.relayId ?? BUILTIN_RELAY_ID) === relayId;
}

export function relayEndpointsChanged(before: ApiRelayProfile, after: ApiRelayProfile): boolean {
  return before.baseUrl !== after.baseUrl
    || before.anthropicBaseUrl !== after.anthropicBaseUrl
    || before.geminiBaseUrl !== after.geminiBaseUrl;
}
