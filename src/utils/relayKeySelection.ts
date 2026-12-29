import { normalizeRelayEndpoint } from './apiRelayProfiles';

export function relayKeyCatalog(models: string[], preferred: string, verified: boolean) {
  if (!verified) return [];
  const match = models.find(model => model.toLowerCase() === preferred.toLowerCase());
  return match ? [match, ...models.filter(model => model !== match)] : models;
}

export function matchesRelayKey(
  account: { auth_mode?: string; api_base_url?: string; openai_api_key?: string } | null,
  url: string, key: string,
) {
  if (!account?.api_base_url || !key || account.auth_mode?.toLowerCase() !== 'apikey'
      || account.openai_api_key?.trim() !== key) return false;
  try {
    return normalizeRelayEndpoint(account.api_base_url) === normalizeRelayEndpoint(url);
  } catch { return false; }
}
