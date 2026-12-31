import type { ApiKeyFunVaultData } from '../services/apiKeyFunVault';
import { buildCodexProviderGatewayBindId, CODEX_API_SERVICE_BIND_ID, type InstanceProfile } from '../types/instance';
import type { CodexAccount } from '../types/codex';
import { belongsToRelay } from './apiRelayProfiles';
import { matchesRelayKey } from './relayKeySelection';
import { resolveCodexAccountDisplayName } from './codexAccountDisplayName';

export type BindingState = 'checking' | 'unavailable' | 'unbound' | 'service' | 'different' | 'verified';
export type BindingSummary = {
  state: BindingState;
  running?: boolean;
  label?: string;
  keyLabel?: string;
  model?: string;
  plan?: string;
  isApi?: boolean;
};

type Account = Pick<CodexAccount, 'id'|'email'|'auth_mode'|'api_base_url'|'openai_api_key'|
  'api_provider_name'|'api_provider_id'|'account_name'|'api_startup_model'|'plan_type'>;
type Profile = Pick<InstanceProfile, 'bindAccountId'|'running'|'isDefault'>;

// Resolve the DEFAULT profile, never the selected relay, last used key or first model.
// Only return display data. An arbitrary key alias can itself contain a credential.
export function bindingSummary(
  profiles: Profile[], account: Account | null, vault?: ApiKeyFunVaultData,
): BindingSummary {
  const profile = profiles.find(p => p.isDefault);
  if (!profile) return { state: 'unavailable' };
  const running = profile.running;
  if (!profile.bindAccountId) return { state: 'unbound', running };
  if (profile.bindAccountId === CODEX_API_SERVICE_BIND_ID) return { state: 'service', running };
  if (!account || (account.id !== profile.bindAccountId &&
    buildCodexProviderGatewayBindId(account.id) !== profile.bindAccountId)) return { state: 'different', running };
  const secret = account.openai_api_key?.trim();
  const safe = (text?: string | null) => {
    const value = text?.trim();
    return !value || (secret && value.includes(secret)) || /sk-[\w-]{12,}/i.test(value) ? undefined : value;
  };
  const isApi = account.auth_mode?.trim().toLowerCase() === 'apikey'
    && account.api_provider_id !== 'cockpit_chatgpt_plan' && !account.id.startsWith('chatgpt_plan_');
  if (!isApi) {
    return { state:'verified', running, isApi, plan: safe(account.plan_type),
      label: safe(account.account_name) ?? safe(account.email) };
  }
  const matches = vault?.keys.flatMap(key => {
    const site = vault.relays.find(relay => belongsToRelay(key, relay.id));
    return site && matchesRelayKey(account, site.baseUrl, key.key.trim()) ? [{ key, site }] : [];
  }) ?? [];
  const unique = matches.length === 1 ? matches[0] : undefined;
  return {
    state:'verified', running, isApi,
    label: safe(unique?.site.name) ?? safe(account.api_provider_name)
      ?? safe(resolveCodexAccountDisplayName(account)) ?? 'API',
    keyLabel: safe(unique?.key.name),
    model: safe(account.api_startup_model),
  };
}
