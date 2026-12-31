import type { ApiKeyFunVaultData } from '../../services/apiKeyFunVault';
import type { CodexAccount } from '../../types/codex';
import type { InstanceProfile } from '../../types/instance';
import { CODEX_PROVIDER_GATEWAY_BIND_PREFIX } from '../../types/instance';
import { normalizeRelayEndpoint, type ApiRelayProfile } from '../../utils/apiRelayProfiles';

export function matchingSites(sites: ApiRelayProfile[], url: string): ApiRelayProfile[] {
  try {
    const normalized = normalizeRelayEndpoint(url);
    return sites.filter(site => normalizeRelayEndpoint(site.baseUrl) === normalized);
  } catch {
    return [];
  }
}

// Only account configuration can describe routing. A /models result is not a vision test.
export function relayVision(account: Pick<CodexAccount, 'api_model_vision_support' | 'api_supports_vision' | 'api_vision_routing_model'> | undefined, model: string, gateway: boolean) {
  if (!account) return { kind: 'unknown' } as const;
  const flag = Object.entries(account.api_model_vision_support ?? {})
    .find(([id]) => id.toLowerCase() === model.toLowerCase())?.[1];
  if (flag ?? account.api_supports_vision) return { kind: 'enabled' } as const;
  const route = account.api_vision_routing_model?.trim();
  if (gateway && route && route.toLowerCase() !== model.toLowerCase()) {
    return { kind: 'route', route } as const;
  }
  return { kind: flag === false ? 'disabled' : 'unknown' } as const;
}

export function boundAccountId(profile: Pick<InstanceProfile, 'bindAccountId'> | undefined, current: Pick<CodexAccount, 'id'> | null) {
  if (!profile || !current) return null;
  const target = profile.bindAccountId;
  if (!target) return null;
  if (target === current.id || target === CODEX_PROVIDER_GATEWAY_BIND_PREFIX + current.id) {
    return current.id;
  }
  return null;
}


export function maskedSuffix(secret: string) {
  return secret.length > 8 ? '··' + secret.slice(-4) : '••••';
}

export type MergeChoice = 'key' | 'update' | 'create';

// Re-check endpoint and duplicate key inside the serialized vault update. Adding
// a credential never changes the existing site's protocol or other endpoints.
export function mergeRelay(
  data: ApiKeyFunVaultData, incoming: ApiRelayProfile, key: string,
  choice?: MergeChoice, existingId?: string,
): ApiKeyFunVaultData {
  const matches = matchingSites(data.relays, incoming.baseUrl);
  const existing = matches.find(site => site.id === existingId);
  if (matches.length && !choice) throw new Error('relay_duplicate');
  if ((choice === 'key' || choice === 'update') && !existing) throw new Error('relay_changed');
  if (choice === 'key' && !key) throw new Error('key');
  const target = choice === 'create' ? undefined : existing;
  const relayId = target?.id ?? incoming.id;
  const duplicate = data.keys.some(k => k.relayId === relayId && k.key === key);
  if (choice === 'key' && duplicate) throw new Error('duplicate_key');
  const now = Date.now();
  const keys = key && !duplicate ? [{
    id: crypto.randomUUID(), key, relayId,
    name: 'API ' + maskedSuffix(key),
    defaultModel: incoming.codex?.model?.trim() || undefined,
    createdAt: now, lastUsedAt: now,
  }, ...data.keys] : data.keys;
  const relays = !target ? [...data.relays, incoming]
    : choice !== 'update' ? data.relays
    : data.relays.map(site => site.id !== target.id ? site : {
      ...site, name: incoming.name,
      // Keep optional configuration absent from the imported TOML.
      codex: { ...site.codex, ...Object.fromEntries(Object.entries(incoming.codex ?? {})
        .filter(([, value]) => value != null && value !== '')) },
    });
  return { ...data, keys, relays, activeRelayId: relayId };
}

export function safeAlias(name: string, key: string) {
  const alias = name.trim();
  if (!alias || (key && alias.includes(key)) || /sk-[\w-]{10,}/i.test(alias)
    || /^[a-z0-9_\-]{24,}$/i.test(alias) || /^(?:sk-.*|.{0,6})[•*]{3,}/i.test(alias)) return 'API';
  return alias;
}
