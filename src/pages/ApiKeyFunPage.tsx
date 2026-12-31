import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { ask, save } from '@tauri-apps/plugin-dialog';
import { useCodexAccountStore } from '../stores/useCodexAccountStore';
import { sameSwitchTarget } from '../components/codex/accountWorkflow';
import { matchesRelayKey, relayKeyCatalog } from '../utils/relayKeySelection';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, Check, CircleAlert, Loader2, Plus, Search, Settings2,
  ArrowLeftRight, Image, ImageOff, CircleHelp, Route, FlaskConical, Ellipsis, RefreshCw,
  BookmarkPlus, Wallet, AppWindow,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
  Copy,
  Pencil,
  X,
} from 'lucide-react';
import {
  queryModelProviderUsage,
  type ModelProviderUsageSummary,
} from '../services/modelProviderUsageService';
import {
  APIKEY_FUN_PROVIDER_BASE_URL,
  APIKEY_FUN_SOURCE_TAG,
} from '../utils/apikeyFunLinks';
import {
  dispatchApiKeyFunPrefillEvent,
  getApiKeyFunPrefillPage,
  type ApiKeyFunPrefillTarget,
} from '../utils/apiKeyFunPrefill';
import { isApiKeyFunGeminiModel, resolveApiKeyFunGrokModel } from '../utils/apikeyFunClientConfigs';
import { ApiKeyFunKeyConfigModal } from '../components/apiKeyFun/ApiKeyFunKeyConfigModal';
import { ApiRelayPicker } from '../components/apiKeyFun/ApiRelayPicker';
import { ModalErrorMessage, useModalErrorState } from '../components/ModalErrorMessage';
import {
  exportLegacyApiKeyFunVault,
  initializeApiKeyFunVault,
  requiresApiKeyFunRecovery,
  restoreApiKeyFunVault,
  subscribeApiKeyFunVault,
  updateApiKeyFunVault,
  type ApiKeyFunVaultData,
  type ManagedApiKey,
} from '../services/apiKeyFunVault';
import { checkApiRelay, relayError, type RelayCheck } from '../services/apiRelay';
import { hasLegacyRelay, belongsToRelay, BUILTIN_RELAY_ID, type ApiRelayProfile } from '../utils/apiRelayProfiles';
import { BindingHero } from '../components/BindingHero';
import { consumeRelayDestination, selectProviderDestination } from '../components/layout/relayNavigation';
import { usePrivacyMode } from '../hooks/usePrivacyMode';
import { maskSensitiveValue } from '../utils/privacy';
import { boundAccountId, relayVision, maskedSuffix, safeAlias } from '../components/apiKeyFun/relayWorkspace';
import { listInstancesForLaunchConfirmation } from '../services/codexInstanceService';
import { resolveCodexProviderAccessMode, supportsProviderPicker } from '../utils/codexDeepSeekAccess';
import { resolveCodexAccountDisplayName } from '../utils/codexAccountDisplayName';
import { testCodexModelProviderChatBatch } from '../services/codexModelProviderService';
import type { InstanceProfile } from '../types/instance';
import './ApiKeyFunPage.css';

const legacyRelay: ApiRelayProfile = {
  id: BUILTIN_RELAY_ID,
  name: 'api.apikey.fan',
  baseUrl: APIKEY_FUN_PROVIDER_BASE_URL,
  anthropicBaseUrl: APIKEY_FUN_PROVIDER_BASE_URL.replace(/\/v1$/i, ''),
  usageType: 'sub2api',
};

function maskKey(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 6)}****${trimmed.slice(-4)}`;
}

function formatNumber(value?: number | null, suffix = ''): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--';
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: value >= 100 ? 0 : 4,
  }).format(value);
  return suffix ? `${formatted} ${suffix}` : formatted;
}

function usagePrimaryValue(summary: ModelProviderUsageSummary | null): string {
  if (!summary) return '--';
  const unit = summary.unit ?? '';
  if (summary.quotaUnlimited) return 'Unlimited';
  if (typeof summary.remaining === 'number') return formatNumber(summary.remaining, unit);
  if (typeof summary.quotaRemaining === 'number') return formatNumber(summary.quotaRemaining, unit);
  if (typeof summary.balance === 'number') return formatNumber(summary.balance, unit);
  return '--';
}

function usageValidityTone(summary: ModelProviderUsageSummary | null): 'ok' | 'bad' | 'unknown' {
  if (!summary || typeof summary.isValid !== 'boolean') return 'unknown';
  return summary.isValid ? 'ok' : 'bad';
}

function buildManagedKeyName(key: string): string {
  return maskKey(key);
}

function formatManagedKeyTime(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '--';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

function normalizeModelCatalog(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const models: string[] = [];
  values.forEach((value) => {
    const model = value.trim();
    const key = model.toLowerCase();
    if (!model || seen.has(key)) return;
    seen.add(key);
    models.push(model);
  });
  return models;
}

function isClaudeModelId(value: string): boolean {
  const model = value.trim().toLowerCase();
  return model.startsWith('claude-') || model.startsWith('anthropic/claude-');
}

export function ApiKeyFunPage() {
  const [vault, setVault] = useState<ApiKeyFunVaultData>();
  const [navigationError, setNavigationError] = useState(false);
  const [navigation, setNavigation] = useState<{ relayId:string; keyId?:string }>();
  const { t } = useTranslation();
  useEffect(() => subscribeApiKeyFunVault(setVault), []);
  useEffect(() => {
    const navigate = () => {
      const next = consumeRelayDestination();
      if (!next) return;
      setNavigationError(false);
      void updateApiKeyFunVault(data => {
        if (next.relayId !== BUILTIN_RELAY_ID && !data.relays.some(item => item.id === next.relayId)) throw new Error('missing');
        if (next.keyId && !data.keys.some(k => k.id === next.keyId && belongsToRelay(k, next.relayId))) throw new Error('missing');
        return data.activeRelayId === next.relayId ? data : { ...data, activeRelayId: next.relayId };
      }).then(() => setNavigation(next), () => setNavigationError(true));
    };
    navigate();
    window.addEventListener('cockpit-relay-navigate', navigate);
    return () => window.removeEventListener('cockpit-relay-navigate', navigate);
  }, []);
  useEffect(() => {
    const store = useCodexAccountStore.getState();
    void store.fetchAccounts();
  }, []);

  const options = vault ? [...vault.relays, ...(hasLegacyRelay(vault.keys) ? [legacyRelay] : [])] : [];
  const relay = options.find(item => item.id === vault?.activeRelayId) ?? options[0];
  const managedKeys = vault?.keys.filter(item => relay && belongsToRelay(item, relay.id)) ?? [];

  return (
    <div className="apikey-fun-page">
      <BindingHero />
      {navigationError && <p role="alert" className="relay-navigation-error">{t('apiKeyFun.keyManager.vaultLoadFailed')}</p>}
      <ApiRelayPicker vault={vault} relay={relay} options={options} />
      {(relay || !vault) && <ApiKeyFunRelayPage
        key={relay?.id ?? 'loading'}
        relay={relay ?? legacyRelay}
        loadingVault={!vault}
        managedKeys={managedKeys}
        navigation={navigation?.relayId === relay?.id ? navigation : undefined}
      />}
    </div>
  );
}

function ApiKeyFunRelayPage({ relay, managedKeys, loadingVault, navigation }: {
  navigation?: { relayId:string; keyId?:string };
  relay: ApiRelayProfile;
  managedKeys: ManagedApiKey[];
  loadingVault: boolean;
}) {
  const { t, i18n } = useTranslation();
  const text = (zh: string, en: string) => i18n.language.toLowerCase().startsWith('zh') ? zh : en;
  const ui = (key: string) => t('apiKeyFun.relayUI.' + key);
  const privacy = usePrivacyMode();
  const keyLabel = (item:ManagedApiKey) => {
    const alias = safeAlias(item.name, item.key);
    return alias === 'API' ? alias : maskSensitiveValue(alias, privacy);
  };
  const fullKeyLabel = (item:ManagedApiKey) => keyLabel(item) + ' ' + maskedSuffix(item.key);
  const builtin = relay.id === BUILTIN_RELAY_ID;
  const { baseUrl: providerBaseUrl, anthropicBaseUrl: claudeBaseUrl, usageType } = relay;
  const [apiKey, setApiKey] = useState('');
  const keyInput = useRef<HTMLInputElement>(null);
  const [keyQuery, setKeyQuery] = useState('');
  const inputDialog = useRef<HTMLDialogElement>(null);
  const visionDialog = useRef<HTMLDialogElement>(null);
  const previousKeyId = useRef<string | undefined>(undefined);
  const lastVerified = useRef('');
  const management = useRef<HTMLDialogElement>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  const removal = useRef<HTMLDialogElement>(null);
  const [selectedItem, setSelectedItem] = useState<string>();
  const [detailPane, setDetailPane] = useState<'details' | 'usage' | 'apps'>('details');
  const keyTools = text('密钥详情、额度与应用接入', 'Key details, usage and integrations');
  const [instances, setInstances] = useState<InstanceProfile[]>([]);
  const [instance, setInstance] = useState<InstanceProfile>();
  const [targetId, setTargetId] = useState('');
  const [step, setStep] = useState<'checking' | 'launch' | 'verify'>();
  const [needsVerification, setNeedsVerification] = useState(false);
  const [usageAt, setUsageAt] = useState('');
  const [testing, setTesting] = useState('');
  const [inference, setInference] = useState<Record<string, {success: boolean; duration?: number | null; at: string}>>({});
  const testRequest = useRef(0);
  const selectedKey = managedKeys.find(item => item.id === selectedItem);
  const [keyEditor, setKeyEditor] = useState(false);
  const [savingModel, setSavingModel] = useState(false);
  const [modelFeedback, setModelFeedback] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [usage, setUsage] = useState<ModelProviderUsageSummary | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [queryingUsage, setQueryingUsage] = useState(false);
  const [check, setCheck] = useState<RelayCheck & { savedId?: string; at:string }>();
  const [probe, setProbe] = useState(0);
  const [filter, setFilter] = useState('');
  const [apiKeyModels, setApiKeyModels] = useState<string[]>([]);
  const [authError, setAuthError] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [queryingModels, setQueryingModels] = useState(false);
  const [saveFlash, setSaveFlash] = useState(false);
  const [vaultLoading, setVaultLoading] = useState(true);
  const [vaultLoadFailed, setVaultLoadFailed] = useState(false);
  const [vaultNeedsRecovery, setVaultNeedsRecovery] = useState(false);
  const [vaultRestoreFailed, setVaultRestoreFailed] = useState(false);
  const [vaultExporting, setVaultExporting] = useState(false);
  const [vaultExportFailed, setVaultExportFailed] = useState(false);
  const [vaultWriteFailed, setVaultWriteFailed] = useState(false);
  const [keyActionState, setKeyActionState] = useState<Record<string, {
    target: ApiKeyFunPrefillTarget;
    status: 'success' | 'error';
    message?: string;
  }>>({});
  const initialManagedKeySelectedRef = useRef(false);

  // 别名编辑状态
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState('');

  // 复制状态
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [configKey, setConfigKey] = useState<ManagedApiKey | null>(null);
  const [configModels, setConfigModels] = useState<string[]>([]);
  const configRequest = useRef(0);
  const [configModelsLoading, setConfigModelsLoading] = useState(false);
  const [pendingDeleteKey, setPendingDeleteKey] = useState<ManagedApiKey | null>(null);
  const [deletingKey, setDeletingKey] = useState(false);
  const deletingKeyRef = useRef(false);
  useEffect(() => {
    if (pendingDeleteKey && !removal.current?.open) removal.current?.showModal();
    if (!pendingDeleteKey) removal.current?.close();
  }, [pendingDeleteKey]);
  useEffect(() => {
    if (selectedKey && !management.current?.open) management.current?.showModal();
    if (!selectedKey) management.current?.close();
  }, [selectedKey]);
  useEffect(() => {
    if (keyEditor && !inputDialog.current?.open) inputDialog.current?.showModal();
    if (!keyEditor) inputDialog.current?.close();
  }, [keyEditor]);
  const [readingProfile, setReadingProfile] = useState(false);
  const readProfile = useCallback(async () => {
    setReadingProfile(true);
    try {
      const [rows] = await Promise.all([
        listInstancesForLaunchConfirmation(),
        useCodexAccountStore.getState().fetchCurrentAccount({throwOnError:true}),
      ]);
      setInstances(rows);
      setInstance(rows.find(row => row.isDefault || row.id === '__default__'));
    } catch { setInstance(undefined); }
    finally { setReadingProfile(false); }
  }, []);
  useEffect(() => {
    void readProfile();
    return () => { ++testRequest.current; };
  }, [readProfile]);
  const deleteError = useModalErrorState();

  const currentKey = apiKey.trim();
  const currentSavedKey = useMemo(
    () => managedKeys.find((item) => item.key === currentKey),
    [currentKey, managedKeys],
  );
  const apiKeyFunModelCatalog = useMemo(
    () => normalizeModelCatalog(apiKeyModels),
    [apiKeyModels],
  );
  const filtered = apiKeyFunModelCatalog.filter(id => id.toLowerCase().includes(filter.trim().toLowerCase()));
  const defaultModel = currentSavedKey?.defaultModel?.trim() || relay.codex?.model?.trim() || '';
  const accounts = useCodexAccountStore(state => state.accounts);
  const currentAccount = useCodexAccountStore(state => state.currentAccount);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const matches = currentSavedKey
    ? accounts.filter(account => matchesRelayKey(account, providerBaseUrl, currentKey)) : [];
  const verifiedId = boundAccountId(instance, currentAccount);
  const chosenAccount = matches.length === 1 ? matches[0] : matches.find(a => a.id === targetId);
  const inUse = !!verifiedId && matchesRelayKey(currentAccount, providerBaseUrl, currentKey)
    && (!chosenAccount || chosenAccount.id === verifiedId);
  const displayAccount = chosenAccount ?? (inUse ? currentAccount ?? undefined : undefined);
  const modelPreference = apiKeyFunModelCatalog.find(model => model.toLowerCase() === defaultModel.toLowerCase());
  const appliesModel = !!modelPreference && supportsProviderPicker(chosenAccount)
    && resolveCodexProviderAccessMode(chosenAccount) === 'gateway';
  const updateModel = appliesModel && modelPreference !== chosenAccount?.api_startup_model;
  const modelListed = !updateModel || chosenAccount?.api_model_catalog?.some(m => m.toLowerCase() === modelPreference?.toLowerCase());
  const needsModelUpdate = !!(updateModel && modelListed);
  const profileName = (id: string) => {
    const account = accounts.find(item => item.id === id) ?? (currentAccount?.id === id ? currentAccount : null);
    if (!account) return text('待核对', 'Unconfirmed');
    const name = resolveCodexAccountDisplayName(account);
    return maskSensitiveValue(account.openai_api_key && name.includes(account.openai_api_key) ? 'API' : name,
      privacy);
  };
  const source = verifiedId ? profileName(verifiedId) : text('绑定待确认','Unconfirmed');
  const partialModel = !!chosenAccount && !!defaultModel && (!appliesModel || !modelListed);
  const gateway = resolveCodexProviderAccessMode(displayAccount) === 'gateway';
  const preferredVision = relayVision(displayAccount, defaultModel, gateway);
  const chooseTarget = matches.length > 1 && !chosenAccount;
  const missingDefault = Boolean(check && defaultModel && !apiKeyFunModelCatalog.some(
    model => model.toLowerCase() === defaultModel.toLowerCase(),
  ));
  const visibleKeys = managedKeys.filter(item =>
    item.name.toLowerCase().includes(keyQuery.trim().toLowerCase()) || maskKey(item.key).endsWith(keyQuery.trim()),
  );
  const configuredModels = useMemo(
    () => relayKeyCatalog(apiKeyFunModelCatalog, defaultModel,
      !!check && check.savedId === currentSavedKey?.id && !modelsError && !queryingModels),
    [check, currentSavedKey?.id, modelsError, queryingModels, defaultModel, apiKeyFunModelCatalog],
  );
  const modelCatalogText = useMemo(
    () => apiKeyFunModelCatalog.join('\n').toLowerCase(),
    [apiKeyFunModelCatalog],
  );
  const canAddCurrentKeyToCodex = builtin ? modelCatalogText.includes('gpt') : configuredModels.length > 0;
  const canAddCurrentKeyToClaude = Boolean(claudeBaseUrl) && apiKeyFunModelCatalog.some(isClaudeModelId);
  const canAddCurrentKeyToGrok = Boolean(resolveApiKeyFunGrokModel(apiKeyFunModelCatalog));
  const geminiModels = apiKeyFunModelCatalog.filter(isApiKeyFunGeminiModel);
  const canAddCurrentKeyToGemini = (builtin || Boolean(relay.geminiBaseUrl)) && geminiModels.length > 0;
  const canShowTargetActions = canAddCurrentKeyToCodex || canAddCurrentKeyToClaude || canAddCurrentKeyToGrok || canAddCurrentKeyToGemini;
  const canPrefillCurrentKey =
    Boolean(currentSavedKey) && !queryingModels && configuredModels.length > 0;

  async function verifyBinding(id: string) {
    const store = useCodexAccountStore.getState();
    setStep('verify');
    await store.fetchCurrentAccount({ throwOnError: true });
    const instances = await listInstancesForLaunchConfirmation();
    const profile = instances.find(row => row.isDefault || row.id === '__default__');
    setInstance(profile);
    setInstances(instances);
    const actual = useCodexAccountStore.getState().currentAccount;
    if (boundAccountId(profile, actual) !== id || !matchesRelayKey(actual, providerBaseUrl, currentKey)) {
      throw new Error('switch_unconfirmed');
    }
    if (needsModelUpdate && actual?.api_startup_model?.toLowerCase() !== modelPreference?.toLowerCase()) {
      throw new Error('model_unconfirmed');
    }
    if (!profile?.running) {
      setSwitchError(text('绑定已核对，Codex 尚未运行。请检查实例启动状态。','Binding verified. Codex is not running. Check the instance.'));
    }
    setNeedsVerification(false);
    window.dispatchEvent(new Event('cockpit-binding-verified'));
  }

  async function activateKey(recheckOnly = false) {
    if (!chosenAccount || switching || (!recheckOnly && (!canPrefillCurrentKey || missingDefault || savingModel))) return;
    setSwitching(true);
    setSwitchError('');
    let changed = recheckOnly;
    try {
      const store = useCodexAccountStore.getState();
      if (!recheckOnly) {
        lastVerified.current = source + ' · ' + new Date().toLocaleTimeString();
        setStep('checking');
        const [rows] = await Promise.all([listInstancesForLaunchConfirmation(), store.fetchAccounts({ throwOnError: true })]);
        const latest = rows.find(row => row.isDefault || row.id === '__default__');
        if (!sameSwitchTarget(instance, latest)) {
          setInstance(latest);
          throw new Error('instance_changed');
        }
        const fresh = useCodexAccountStore.getState().accounts.find(a => a.id === chosenAccount.id);
        if (!fresh || !matchesRelayKey(fresh, providerBaseUrl, currentKey)) throw new Error('account_changed');
        if (needsModelUpdate && modelPreference) {
          if (!supportsProviderPicker(fresh) || resolveCodexProviderAccessMode(fresh) !== 'gateway'
              || !fresh.api_model_catalog?.some(m => m.toLowerCase() === modelPreference.toLowerCase())) {
            throw new Error('catalog_changed');
          }
          // Leave the access mode, image accounts and user-curated model catalog untouched.
          changed = true;
          const result = await store.updateAccountInstanceAccess(fresh.id, null, modelPreference);
          if (!matchesRelayKey(result, providerBaseUrl, currentKey)
              || result.api_startup_model?.toLowerCase() !== modelPreference.toLowerCase()) {
            throw new Error('model_unconfirmed');
          }
        }
        setStep('launch');
        changed = true;
        await store.switchAccount(fresh.id, { launchAfterSwitch: true });
      }
      await verifyBinding(chosenAccount.id);
    } catch (reason) {
      setNeedsVerification(changed);
      if (changed) setInstance(undefined);
      setSwitchError(changed ? text('绑定待确认，请重新核对。', 'Binding unconfirmed. Check again.') : String(reason).includes('instance_changed')
        ? text('实例状态已变化，请重新确认。','The instance changed. Review it again.') : t('apiKeyFun.switchFailed'));
    } finally {
      setStep(undefined);
      setSwitching(false);
      confirmation.current?.close();
    }
  }

  async function testInference(model: string) {
    if (!currentSavedKey || !canPrefillCurrentKey || !configuredModels.includes(model) || testing) return;
    const ticket = ++testRequest.current;
    const prompt = 'Reply with OK.';
    const approved = await ask(text(
      '向 ' + relay.name + ' 的 ' + model + ' 发送一条测试请求，可能产生费用。仅发送 “' + prompt + '”，不包含已有对话或图片。',
      'Send one potentially billable request to ' + model + ' at ' + relay.name + '? Only “' + prompt + '” will be sent, without conversations or images.',
    ), { title: text('测试推理', 'Test inference'), kind: 'warning' }).catch(() => false);
    if (!approved || ticket !== testRequest.current) return;
    setTesting(model);
    try {
      const wire = relay.codex?.wireApi;
      const target = {
        providerId: relay.id, providerName: relay.name, baseUrl: providerBaseUrl,
        apiKeyId: currentSavedKey.id, apiKey: currentKey, modelCatalog: [model],
        wireApi: displayAccount?.api_wire_api ?? (wire === 'chat_completions' || wire === 'anthropic' ? wire : 'responses') as 'chat_completions' | 'anthropic' | 'responses',
        authScheme: displayAccount?.api_auth_scheme ?? undefined,
      };
      const result = await testCodexModelProviderChatBatch({ targets: [target], model, prompt, runId: crypto.randomUUID() });
      const record = result.records.find(entry => entry.providerId === relay.id && entry.modelId === model);
      if (!record) throw new Error('model_unconfirmed');
      if (ticket === testRequest.current) setInference(values => ({
        ...values, [model]: { success: record.success, duration: record.durationMs, at: new Date().toLocaleTimeString() },
      }));
    } catch {
      if (ticket === testRequest.current) setInference(values => ({
        ...values, [model]: { success: false, at: new Date().toLocaleTimeString() },
      }));
    } finally {
      if (ticket === testRequest.current) setTesting('');
    }
  }

  const loadSavedKeys = useCallback(async () => {
    setVaultLoading(true);
    setVaultLoadFailed(false);
    setVaultNeedsRecovery(false);
    setVaultRestoreFailed(false);
    try {
      await initializeApiKeyFunVault();
    } catch (error) {
      if (requiresApiKeyFunRecovery(error)) setVaultNeedsRecovery(true);
      else setVaultLoadFailed(true);
    } finally {
      setVaultLoading(false);
    }
  }, []);

  const restoreSavedKeys = async () => {
    setVaultLoading(true);
    setVaultRestoreFailed(false);
    try {
      await restoreApiKeyFunVault();
      setVaultNeedsRecovery(false);
      setVaultLoadFailed(false);
      setVaultWriteFailed(false);
    } catch (error) {
      if (String(error).includes('apikey_fun_vault_already_exists')) await loadSavedKeys();
      else setVaultRestoreFailed(true);
    } finally {
      setVaultLoading(false);
    }
  };

  const exportSavedKeys = async () => {
    setVaultExporting(true);
    setVaultExportFailed(false);
    try {
      const path = await save({
        defaultPath: 'apikey_fun_legacy_keys.json',
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (path) await exportLegacyApiKeyFunVault(path);
    } catch {
      setVaultExportFailed(true);
    } finally {
      setVaultExporting(false);
    }
  };

  useEffect(() => {
    void loadSavedKeys();
  }, [loadSavedKeys]);

  useEffect(() => {
    if (initialManagedKeySelectedRef.current) return;
    if (apiKey.trim()) {
      initialManagedKeySelectedRef.current = true;
      return;
    }
    const recent = managedKeys.reduce<ManagedApiKey | undefined>((latest, item) =>
      !latest || item.lastUsedAt > latest.lastUsedAt ? item : latest, undefined);
    const firstKey = recent?.key.trim();
    if (firstKey) {
      initialManagedKeySelectedRef.current = true;
      setApiKey(firstKey);
    }
  }, [apiKey, managedKeys]);

  const changeSavedKeys = useCallback(async (
    update: (keys: ManagedApiKey[]) => ManagedApiKey[],
    reportFailure?: (needsRecovery: boolean) => void,
  ) => {
    setVaultWriteFailed(false);
    try {
      await updateApiKeyFunVault((data) => {
        const keys = update(data.keys);
        return keys.length === data.keys.length && keys.every((item, index) => item === data.keys[index])
          ? data
          : { ...data, keys };
      });
      setVaultLoadFailed(false);
      return true;
    } catch (error) {
      const needsRecovery = requiresApiKeyFunRecovery(error);
      if (needsRecovery) setVaultNeedsRecovery(true);
      if (reportFailure) reportFailure(needsRecovery);
      else if (!needsRecovery) setVaultWriteFailed(true);
      return false;
    }
  }, []);

  useEffect(() => {
    if (!saveFlash) return undefined;
    const timer = window.setTimeout(() => setSaveFlash(false), 1500);
    return () => window.clearTimeout(timer);
  }, [saveFlash]);

  const matchesCurrentRelayKey = useCallback(
    (item: ManagedApiKey, key: string) => item.key === key && belongsToRelay(item, relay.id),
    [relay.id],
  );

  // Only probe a saved key or an explicitly submitted draft. Never send partial input.
  const savedId = currentSavedKey?.id;
  const catalogUrl = relay.codex?.catalogUrl;
  const actorHeader = relay.codex?.actorHeader;
  useEffect(() => {
    const key = apiKey.trim();
    setCheck(undefined);
    setUsageAt('');
    setAuthError(false);
    ++testRequest.current;
    setTesting('');
    setInference({});
    setTargetId('');
    setNeedsVerification(false);
    setSwitchError('');
    setFilter('');
    setModelFeedback('');
    if (!key || (!savedId && !probe)) {
      setUsage(null);
      setUsageError(null);
      setQueryingUsage(false);
      setApiKeyModels([]);
      setModelsError(null);
      setQueryingModels(false);
      return undefined;
    }

    let cancelled = false;
    setUsage(null);
    setUsageError(null);
    setModelsError(null);
    setApiKeyModels([]);
    setQueryingUsage(Boolean(usageType));
    setQueryingModels(true);

    const timer = window.setTimeout(() => {
      if (usageType) void queryModelProviderUsage({
        baseUrl: providerBaseUrl,
        apiKey: key,
        integrationType: usageType,
      })
        .then((nextUsage) => {
          if (cancelled) return;
          const nextStatus = usageValidityTone(nextUsage);
          const nextRemaining = usagePrimaryValue(nextUsage);
          setUsage(nextUsage);
          void changeSavedKeys((items) => items.map((item) => (
            matchesCurrentRelayKey(item, key)
              ? {
                  ...item,
                  lastUsedAt: Date.now(),
                  lastStatus: nextStatus,
                  lastRemaining: nextRemaining,
                }
              : item
          )));
        })
        .catch(() => {
          if (cancelled) return;
          setUsage(null);
          setUsageError(t('apiKeyFun.relayUI.usageFailed'));
          void changeSavedKeys((items) => items.map((item) => (
            matchesCurrentRelayKey(item, key)
              ? {
                  ...item,
                  lastUsedAt: Date.now(),
                  lastStatus: 'bad',
                  lastRemaining: '--',
                }
              : item
          )));
        })
        .finally(() => {
          if (!cancelled) {
            setQueryingUsage(false);
            setUsageAt(new Date().toLocaleTimeString());
          }
        });
      void checkApiRelay({ baseUrl: providerBaseUrl, codex: { catalogUrl, actorHeader } }, key)
        .then(result => {
          if (cancelled) return;
          setCheck({ ...result, savedId, at: new Date().toLocaleTimeString() });
          setApiKeyModels(result.models);
        })
        .catch(error => {
          if (!cancelled) {
            setAuthError(/^http_(401|403)$/.test(String(error)));
            setModelsError(relayError(error, t));
          }
        })
        .finally(() => {
          if (!cancelled) setQueryingModels(false);
        });
    }, probe ? 0 : 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [apiKey, savedId, probe, changeSavedKeys, matchesCurrentRelayKey, providerBaseUrl, catalogUrl, actorHeader, t, usageType]);

  async function saveDefaultModel(model: string) {
    if (savingModel || !currentSavedKey || !configuredModels.includes(model)) return;
    setSavingModel(true);
    setModelFeedback('');
    try {
      await updateApiKeyFunVault(data => {
        const current = data.relays.find(item => item.id === relay.id);
        if (!builtin && (!current || current.baseUrl !== relay.baseUrl)) throw new Error('relay_changed');
        const target = data.keys.find(item => item.id === currentSavedKey.id && matchesCurrentRelayKey(item, currentKey));
        if (!target) throw new Error('key_changed');
        return { ...data, keys: data.keys.map(item => item === target ? { ...item, defaultModel: model } : item) };
      });
      setModelFeedback(t('apiKeyFun.defaultSaved', { model }));
    } catch {
      setModelFeedback(t('apiKeyFun.keyManager.vaultWriteFailed'));
    } finally {
      setSavingModel(false);
    }
  }

  function startKeyInput() {
    if (!keyEditor) previousKeyId.current = currentSavedKey?.id;
    setShowApiKey(false);
    setApiKey('');
    setProbe(0);
    setKeyQuery('');
    setUsageError(null);
    setKeyEditor(true);
    window.requestAnimationFrame(() => keyInput.current?.focus());
  }

  async function cancelInput() {
    if (currentKey && !currentSavedKey && !await ask(text('放弃未保存的密钥？','Discard the unsaved key?'), {
      kind:'warning', okLabel:text('放弃','Discard'), cancelLabel:text('继续编辑','Keep editing'),
    })) return;
    setApiKey(managedKeys.find(item => item.id === previousKeyId.current)?.key || '');
    setProbe(0);
    setShowApiKey(false);
    setKeyEditor(false);
  }

  // 保存密钥
  const handleSaveCurrentKey = useCallback(async () => {
    const key = apiKey.trim();
    if (!key) {
      setUsageError(t('apiKeyFun.error.missingApiKey', '请输入 API Key。'));
      return;
    }
    if (!/^[!-~]+$/.test(key)) { setUsageError(t('apiKeyFun.relayUI.key')); return; }
    const now = Date.now();
    const nextStatus = usageValidityTone(usage);
    const nextRemaining = usage ? usagePrimaryValue(usage) : undefined;
    const saved = await changeSavedKeys((items) => {
      const existing = items.find((item) => matchesCurrentRelayKey(item, key));
      if (existing) {
        return items.map((item) => (
          item.id === existing.id
            ? {
                ...item,
                lastUsedAt: now,
                lastStatus: nextStatus,
                lastRemaining: nextRemaining,
              }
            : item
        ));
      }
      return [
        {
          id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
          key,
          relayId: builtin ? undefined : relay.id,
          name: buildManagedKeyName(key),
          createdAt: now,
          lastUsedAt: now,
          lastStatus: nextStatus,
          lastRemaining: nextRemaining,
        },
        ...items,
      ];
    });
    if (!saved) return;
    setUsageError(null);
    setKeyQuery('');
    setShowApiKey(false);
    setKeyEditor(false);
    setSaveFlash(true);
  }, [apiKey, builtin, changeSavedKeys, matchesCurrentRelayKey, relay.id, t, usage]);

  const setManagedKeyAction = useCallback((
    id: string,
    state: { target: ApiKeyFunPrefillTarget; status: 'success' | 'error'; message?: string },
  ) => {
    setKeyActionState((items) => ({ ...items, [id]: state }));
  }, []);

  const handlePrefillTarget = useCallback((
    target: ApiKeyFunPrefillTarget,
    item: ManagedApiKey,
  ) => {
    if (!configuredModels.length || item.id !== currentSavedKey?.id) return;
    const key = item.key.trim();
    if (!key) {
      setManagedKeyAction(item.id, {
        target,
        status: 'error',
        message: t('apiKeyFun.error.missingApiKey', '请输入 API Key。'),
      });
      return;
    }
    setSelectedItem(undefined);
    const page = getApiKeyFunPrefillPage(target);
    const targetName = target === 'codex'
      ? 'Codex'
      : target === 'claude_desktop'
        ? 'Claude'
        : target === 'grok' ? 'Grok CLI' : 'Claude CLI';
    window.dispatchEvent(new CustomEvent<typeof page>('app-request-navigate', { detail: page }));
    window.setTimeout(() => {
      dispatchApiKeyFunPrefillEvent({
        target,
        apiKey: key,
        apiKeyName: safeAlias(item.name, key) === 'API' ? 'API ' + maskedSuffix(key) : item.name,
        providerName: relay.name,
        baseUrl: target === 'codex' || target === 'grok' ? providerBaseUrl : claudeBaseUrl,
        sourceTag: builtin ? APIKEY_FUN_SOURCE_TAG : undefined,
        modelCatalog: configuredModels,
      });
    }, 0);
    setManagedKeyAction(item.id, {
      target,
      status: 'success',
      message: t('apiKeyFun.keyManager.prefillOpened', {
        defaultValue: '已打开 {{target}} 添加弹窗，请确认保存',
        target: targetName,
      }),
    });
  }, [configuredModels, currentSavedKey, builtin, claudeBaseUrl, providerBaseUrl, relay.name, setManagedKeyAction, t]);

  const handleOpenKeyConfig = useCallback(async (item: ManagedApiKey, knownModels?: string[]) => {
    setSelectedItem(undefined);
    const request = ++configRequest.current;
    if (knownModels) {
      if (!knownModels.length) return;
      setConfigKey(item);
      setConfigModels(knownModels);
      setConfigModelsLoading(false);
      return;
    }
    setConfigModels([]);
    setConfigModelsLoading(true);
    try {
      const { models } = await checkApiRelay(relay, item.key);
      if (request !== configRequest.current) return;
      const catalog = normalizeModelCatalog(models);
      if (!catalog.length) throw new Error('format');
      setConfigModels(catalog);
      setConfigKey(item);
    } catch (error) {
      if (request === configRequest.current) setSwitchError(relayError(error, t));
    } finally {
      if (request === configRequest.current) setConfigModelsLoading(false);
    }
  }, [relay, t]);

  // 切换密钥
  const handleUseManagedKey = useCallback((item: ManagedApiKey) => {
    ++configRequest.current;
    setConfigModelsLoading(false);
    setFilter('');
    setProbe(0);
    setShowApiKey(false);
    setKeyEditor(false);
    setApiKey(item.key);
    setUsageError(null);
    void changeSavedKeys((items) => items.map((nextItem) => (
      nextItem.id === item.id ? { ...nextItem, lastUsedAt: Date.now() } : nextItem
    )));
  }, [changeSavedKeys]);

  const lastNavigation = useRef<typeof navigation>(undefined);
  useEffect(() => {
    if (!navigation || navigation === lastNavigation.current) return;
    lastNavigation.current = navigation;
    const key = managedKeys.find(item => item.id === navigation.keyId);
    if (!key) return;
    setKeyQuery('');
    handleUseManagedKey(key);
    window.requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(
      '.relay-key.active .relay-key-select')?.focus());
  }, [navigation, managedKeys, handleUseManagedKey]);

  const closeDeleteKeyDialog = () => {
    if (deletingKeyRef.current) return;
    deleteError.clear();
    setPendingDeleteKey(null);
  };

  const handleDeleteManagedKey = async () => {
    if (!pendingDeleteKey || deletingKeyRef.current) return;
    const targetId = pendingDeleteKey.id;
    deletingKeyRef.current = true;
    setDeletingKey(true);
    deleteError.clear();
    try {
      const saved = await changeSavedKeys(
        (items) => items.filter((item) => item.id !== targetId),
        (needsRecovery) => deleteError.report(t(needsRecovery
          ? 'apiKeyFun.keyManager.checkpointAvailable'
          : 'apiKeyFun.keyManager.vaultWriteFailed')),
      );
      if (saved) {
        setPendingDeleteKey(null);
        setSelectedItem(undefined);
        const alternate = managedKeys.find(item => item.id !== targetId);
        setApiKey((current) => current.trim() === pendingDeleteKey.key ? alternate?.key ?? '' : current);
      }
    } finally {
      deletingKeyRef.current = false;
      setDeletingKey(false);
    }
  };

  // 行内重命名密钥管理
  const handleStartRename = useCallback((item: ManagedApiKey, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(item.id);
    setEditNameValue(safeAlias(item.name, item.key));
  }, []);

  const handleSaveRename = useCallback(async (id: string, e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = editNameValue.trim();
    if (!trimmed || !selectedKey || safeAlias(trimmed, selectedKey.key) !== trimmed) return;
    const saved = await changeSavedKeys((items) => items.map((item) => (
      item.id === id && item.name !== trimmed && safeAlias(trimmed, item.key) === trimmed ? { ...item, name: trimmed } : item
    )));
    if (saved) setEditingId(current => current === id ? null : current);
  }, [changeSavedKeys, editNameValue, selectedKey]);

  const handleCancelRename = useCallback(() => {
    setEditingId(null);
  }, []);

  // 复制剪贴板逻辑
  const handleCopyToClipboard = useCallback((text: string, id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!text) return;
    navigator.clipboard.writeText(text)
      .then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
      })
      .catch(() => {
        try {
          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.style.position = 'fixed';
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand('copy');
          document.body.removeChild(textarea);
          setCopiedId(id);
          setTimeout(() => setCopiedId(null), 2000);
        } catch (err) {
          console.error('Failed to copy key', err);
        }
      });
  }, []);

  const actionText = needsVerification ? text('重新核对', 'Check again')
    : authError ? text('更换密钥', 'Replace key')
    : modelsError ? text('重试连接', 'Retry connection')
    : !currentSavedKey ? t('apiKeyFun.addKey')
    : missingDefault ? text('请选择新模型', 'Choose another model')
    : !matches.length && !inUse ? t('apiKeyFun.keyManager.addToCodex')
    : chooseTarget ? text('选择匹配账号', 'Select account')
    : !instance ? text('核对默认实例', 'Check default instance')
    : inUse && !needsModelUpdate ? text('已绑定', 'Bound')
    : inUse ? instance.running ? text('应用模型并重启', 'Apply and restart') : text('应用模型并启动', 'Apply and start')
    : instance.running ? text('切换并重启 Codex', 'Switch and restart Codex') : t('apiKeyFun.switchToCodex');

  const noChange = inUse && !needsModelUpdate && !chooseTarget;
  const disabled = switching || readingProfile || loadingVault || savingModel || (needsVerification
    ? !chosenAccount
    : !!currentSavedKey && !modelsError && (!canPrefillCurrentKey || missingDefault ||
      (!!instance && noChange) || (!matches.length && !canAddCurrentKeyToCodex)));
  const visionName = (model: string) => {
    const state = relayVision(displayAccount, model, gateway);
    return state.kind === 'route' ? text('图片转交 ', 'Route to ') + state.route
      : state.kind === 'disabled' ? text('不支持图片', 'No images')
      : state.kind === 'enabled' ? text('已配置识图', 'Vision configured')
      : text('图片未验证', 'Unverified');
  };
  const actionHint = needsVerification ? text('绑定待确认 · 上次读取 ', 'Unconfirmed · Last read ') + lastVerified.current
    : modelsError ? text('连接失败 · 未更改绑定', 'Connection failed · Binding unchanged')
    : !currentSavedKey ? t('apiKeyFun.keyManager.empty')
    : missingDefault ? t('apiKeyFun.missingDefault')
    : chooseTarget ? text('请选择要绑定的账号','Select the account to bind')
    : noChange ? t('apiKeyFun.inUse')
    : matches.length ? text('待应用 · Codex 默认实例','Pending · Default instance')
    : text('已选密钥 · 尚未关联账号','Selected · No linked account');
  const targetLabel = [relay.name, currentSavedKey && fullKeyLabel(currentSavedKey), defaultModel || chosenAccount?.api_startup_model]
    .filter(Boolean).join('  /  ');

  function doPrimaryAction() {
    if (disabled) return;
    if (needsVerification) { void activateKey(true); return; }
    if (authError || !currentSavedKey) { startKeyInput(); return; }
    if (modelsError) { setProbe(n => n + 1); return; }
    if (!matches.length) { handlePrefillTarget('codex', currentSavedKey); return; }
    if (chooseTarget) { document.getElementById('relay-account-match')?.focus(); return; }
    if (!instance) { void readProfile(); return; }
    confirmation.current?.showModal();
  }

  function viewProvider() {
    visionDialog.current?.close();
    setSelectedItem(undefined);
    selectProviderDestination(providerBaseUrl);
    window.dispatchEvent(new CustomEvent('app-request-navigate', { detail: 'codex' }));
  }

  const testButton = <button type="button" className="btn btn-secondary" title={ui('testHint')}
    disabled={queryingModels || !currentKey || switching || needsVerification}
    onClick={() => setProbe(n => n + 1)}>
    <RefreshCw size={15}/>{ui('test')}
  </button>;

  return <>
    <section className="relay-workspace relay-surface" aria-label={relay.name}>
      <div className="relay-row-head">
        <h2 title={providerBaseUrl}>{loadingVault ? ui('title') : relay.name}</h2>
        {queryingModels ? <span className="relay-catalog waiting" role="status"><Loader2 className="loading-spinner" size={14}/>{ui('testing')}</span>
          : check ? <span className="relay-catalog" role="status" title={'HTTP ' + check.status + ' · ' + check.at + ' · ' + ui('testHint')}>
            {text('目录可读','Catalog read')} · {check.latencyMs} ms <time>{check.at}</time>
          </span> : null}
        {!!managedKeys.length && testButton}
        {!loadingVault && <button className="apikey-fun-icon-button" type="button" title={t('apiKeyFun.addKey')}
          aria-label={t('apiKeyFun.addKey')} onClick={startKeyInput}><Plus size={18}/></button>}
      </div>
            {builtin && isTauri() && !vaultLoadFailed && !vaultNeedsRecovery && (
              <div>
                <button type="button" className="btn btn-secondary btn-sm"
                  disabled={vaultLoading || vaultExporting} onClick={exportSavedKeys}>
                  {t(vaultExporting ? 'common.loading' : 'apiKeyFun.keyManager.exportLegacy')}
                </button>
              </div>
            )}
            {vaultLoadFailed && (
              <div className="apikey-fun-empty-keys" role="alert">
                <span>{t('apiKeyFun.keyManager.vaultLoadFailed')}</span>
                <button className="btn btn-secondary btn-sm" onClick={() => void loadSavedKeys()}>
                  {t('common.retry')}
                </button>
              </div>
            )}
            {vaultNeedsRecovery && !pendingDeleteKey && (
              <div className="apikey-fun-empty-keys" role="alert">
                <span>{t('apiKeyFun.keyManager.checkpointAvailable')}</span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={vaultLoading} onClick={restoreSavedKeys}>
                  {t('apiKeyFun.keyManager.restoreCheckpoint')}
                </button>
              </div>
            )}
            {vaultRestoreFailed && <p role="alert">{t('apiKeyFun.keyManager.checkpointRestoreFailed')}</p>}
            {vaultExportFailed && <p role="alert">{t('apiKeyFun.keyManager.legacyExportFailed')}</p>}
            {vaultWriteFailed && <p role="alert">{t('apiKeyFun.keyManager.vaultWriteFailed')}</p>}
            {vaultLoading && <p role="status">{t('common.loading')}</p>}

      {saveFlash && <p className="relay-note" role="status">{t('apiKeyFun.keyManager.saveFlash')}</p>}
      {managedKeys.length === 0 ? !loadingVault && <div className="relay-empty">
        <KeyRound size={25}/><p>{t('apiKeyFun.keyManager.empty')}</p>
        <button className="btn btn-secondary" onClick={startKeyInput}><Plus size={16}/>{t('apiKeyFun.addKey')}</button>
      </div> : <>
        {(managedKeys.length >= 3 || keyQuery) && <label className="relay-search"><Search size={15}/>
          <input type="search" value={keyQuery} placeholder={text('搜索别名或尾号','Search by alias or suffix')}
            aria-label={t('apiKeyFun.findKey')} onChange={e => setKeyQuery(e.target.value)}/>
        </label>}
        <div className="relay-keys" data-list={managedKeys.length >= 3}>
          {!visibleKeys.length && <p role="status">{ui('noMatch')}</p>}
          {visibleKeys.map(item => {
            const active = item.id === currentSavedKey?.id;
            const bound = verifiedId && matchesRelayKey(currentAccount, providerBaseUrl, item.key);
            return <div key={item.id} className={'relay-key' + (active ? ' active' : '')}>
              <button type="button" className="relay-key-select" aria-pressed={active}
                onContextMenu={event => {
                  event.preventDefault();
                  const tools = event.currentTarget.nextElementSibling as HTMLButtonElement | null;
                  tools?.focus();
                  tools?.click();
                }}
                onKeyDown={event => {
                  if (event.key === 'F10' && event.shiftKey) {
                    event.preventDefault();
                    const tools = event.currentTarget.nextElementSibling as HTMLButtonElement | null;
                    tools?.focus();
                    tools?.click();
                  }
                }}
                title={fullKeyLabel(item)} disabled={switching || savingModel}
                onClick={() => handleUseManagedKey(item)}>
                <KeyRound size={16}/><strong>{keyLabel(item)}</strong>
                <code>{maskedSuffix(item.key)}</code>
                {managedKeys.length >= 3 && <span>{item.defaultModel || relay.codex?.model || '—'}</span>}
                {bound && <em>{text('已绑定','Bound')}</em>}
                {active && <Check size={16} aria-label={t('apiKeyFun.selectedKey')}/>}
              </button>
              <button className="apikey-fun-icon-button" type="button" title={keyTools + ' · Shift+F10'}
                aria-haspopup="dialog" disabled={switching || savingModel} aria-label={keyTools + ' · ' + fullKeyLabel(item)}
                onClick={() => {
                  if (!active) handleUseManagedKey(item);
                  handleCancelRename();
                  setShowApiKey(false);
                  setDetailPane('details');
                  setSelectedItem(item.id);
                }}><Ellipsis size={17}/></button>
            </div>;
          })}
        </div>
        {modelsError && <div className="relay-notice" role="alert"><CircleAlert size={16}/>{modelsError}</div>}
        {matches.length > 1 && <select id="relay-account-match" value={targetId} disabled={switching || needsVerification}
          aria-label={text('选择匹配账号','Select account')} onChange={e => setTargetId(e.target.value)}>
          <option value="">{text('选择匹配账号','Select account')}</option>
          {matches.map((account, i) => {
            const names = instances.filter(item => boundAccountId(item, account))
              .map(item => item.isDefault ? text('默认实例','Default') : item.name);
            return <option value={account.id} key={account.id}>
              {i + 1} · {profileName(account.id)} · {maskedSuffix(currentKey)} · {names.join(', ') || text('未绑定','Unbound')}
            </option>;
          })}
        </select>}
        {missingDefault && <p className="relay-notice"><CircleAlert size={15}/>{t('apiKeyFun.missingDefault')} · {defaultModel}</p>}
        {modelFeedback && <p className="relay-note" role="status">{modelFeedback}</p>}
        <div className="relay-models-top">
          <h3>{text('选择默认模型','Default model')}</h3>
          <span className="relay-counter">{apiKeyFunModelCatalog.length}</span>
          {apiKeyFunModelCatalog.length > 0 && <label className="relay-search">
            <Search size={14}/><input value={filter} type="search" aria-label={ui('search')} placeholder={ui('search')}
              onChange={e => setFilter(e.target.value)}/>
          </label>}
          <button className="relay-text-button" type="button" onClick={() => visionDialog.current?.showModal()}>
            {text('图片处理说明','Image handling')}<CircleHelp size={15}/>
          </button>
        </div>
        <div className="relay-models" key={currentSavedKey?.id}>
          {queryingModels ? <div className="relay-empty waiting">{t('apiKeyFun.models.loadingDesc')}</div>
            : !check ? <div className="relay-empty">{authError ? text('请更换密钥后重试。','Replace the key to retry.') : ui('pending')}</div>
            : !filtered.length ? <div className="relay-empty">{filter ? ui('noMatch') : t('apiKeyFun.models.emptyFromKey')}</div>
            : filtered.map(model => {
              const selected = model.toLowerCase() === defaultModel.toLowerCase();
              const vision = relayVision(displayAccount, model, gateway);
              const Icon = vision.kind === 'route' ? Route : vision.kind === 'enabled' ? Image : ImageOff;
              const result = inference[model];
              const test = text('测试推理 · 可能计费','Test inference · May incur charges');
              return <div className="relay-model" key={model}>
                <button type="button" className="relay-model-select" aria-pressed={selected}
                  title={model + ' · ' + visionName(model)} disabled={!canPrefillCurrentKey || savingModel || switching}
                  onClick={() => { if (!selected) void saveDefaultModel(model); }}>
                  <i aria-hidden="true"/><strong>{model}</strong>
                  {selected && <em>{currentSavedKey?.defaultModel ? text('密钥默认','Key default') : text('站点默认','Site default')}</em>}
                  <span title={visionName(model)}><Icon size={14}/>{visionName(model)}</span>
                </button>
                {result && <small role="status" data-ok={result.success}>
                  {result.success ? text('推理通过','Passed') : text('推理失败','Failed')} · {result.at}
                  {result.duration != null && ' · ' + result.duration + ' ms'}
                </small>}
                <button type="button" className="apikey-fun-icon-button" aria-label={test + ' · ' + model}
                  title={test} onClick={() => void testInference(model)} disabled={!canPrefillCurrentKey || !!testing || switching}>
                  {testing === model ? <Loader2 size={15} className="loading-spinner"/> : <FlaskConical size={15}/>}
                </button>
                <button type="button" className="apikey-fun-icon-button" title={ui('copy')} aria-label={ui('copy') + ' · ' + model}
                  onClick={() => handleCopyToClipboard(model, 'model-' + model)}>
                  {copiedId === 'model-' + model ? <Check size={15}/> : <Copy size={15}/>}
                </button>
              </div>;
            })}
        </div>
      </>}
    </section>
    {!loadingVault && <footer className="relay-commit relay-surface">
      <ArrowLeftRight size={19}/>
      <div aria-live="polite">
        <span title={actionHint}>{actionHint}</span>
        <strong title={targetLabel}>{targetLabel}</strong>
        {partialModel && !missingDefault && !!check && <span>{text('仅保存密钥偏好，启动模型由账号配置决定。','Key preference only. Account controls startup model.')}</span>}
        {switchError && <span className="relay-error" role="alert">{switchError}</span>}
      </div>
      <button type="button" className="btn btn-primary" onClick={doPrimaryAction} disabled={disabled}>
        {actionText}{switching ? <Loader2 size={16} className="loading-spinner"/> : noChange ? <Check size={16}/> : <ArrowRight size={16}/>}
      </button>
    </footer>}
    <dialog className="relay-dialog" ref={confirmation} aria-labelledby="relay-confirm-title"
      onCancel={event => { if (switching) event.preventDefault(); }}>
      <div className="relay-detail">
        <h2 id="relay-confirm-title">{text('确认更改 Codex 默认实例','Review default Codex instance')}</h2>
        <p>{text('当前绑定','Current binding')} · {source}</p>
        <strong>{targetLabel}</strong>
        <p>{chosenAccount && profileName(chosenAccount.id)} · {providerBaseUrl}</p>
        {needsModelUpdate && <p>{text('此账号的启动模型将改为 ', 'This account’s startup model will change to ')}{modelPreference}</p>}
        {partialModel && <p>{text('仅保存密钥偏好，不更改此账号的启动模型。','Only the key preference is saved. The startup model remains unchanged.')}</p>}
        {preferredVision.kind === 'route' && <p>{text('含图片的请求将转交至 ', 'Requests with images will go to ')}{preferredVision.route}</p>}
        <p>{instance?.running ? text('将重启 Codex，请先保存工作。','Codex will restart. Save your work first.')
          : text('将启动 Codex。','Codex will start.')}
          {text('继续旧会话时，已有上下文可能会发送给此供应商。',' Continuing an existing conversation may share its context with this provider.')}</p>
        {step && <p role="status">{step === 'checking' ? text('正在检查账号和实例…','Checking account and instance…')
          : step === 'launch' ? text('正在切换并启动…','Switching and starting…') : text('正在核对绑定…','Verifying binding…')}</p>}
        <footer>
          <button autoFocus className="btn btn-secondary" disabled={switching} onClick={() => confirmation.current?.close()}>{t('common.cancel')}</button>
          <button className="btn btn-primary" disabled={disabled || !chosenAccount} onClick={() => void activateKey()}>{actionText}</button>
        </footer>
      </div>
    </dialog>
    <dialog className="relay-dialog" ref={visionDialog} aria-labelledby="relay-vision-title">
      <div className="relay-detail">
        <h2 id="relay-vision-title">{text('图片处理说明','Image handling')}</h2>
        <p>{text('目录可读只表示能获取模型列表。识图和转交信息来自匹配账号的配置，未用图片实测。',
          'The catalog shows available models. Image support and routes reflect account settings. No image was sent to test vision.')}</p>
        <p>{text('网关会将图片请求转交给标注的模型。推理测试仅发送文字，可能产生费用。','The gateway forwards images to the indicated model. Inference tests send text only and may incur charges.')}</p>
        <footer>
          <button className="btn btn-secondary" onClick={viewProvider}>{text('查看模型供应商','View model provider')}</button>
          <button className="btn btn-primary" onClick={() => visionDialog.current?.close()}>{t('common.close')}</button>
        </footer>
      </div>
    </dialog>

    <dialog className="relay-dialog relay-drawer" ref={inputDialog} aria-label={t('apiKeyFun.addKey')}
      onCancel={event => { event.preventDefault(); void cancelInput(); }}>
      {keyEditor && <div className="relay-detail">
        <div className="relay-heading">
          <h2>{t('apiKeyFun.addKey')} · {relay.name}</h2>
          <button type="button" className="apikey-fun-icon-button" onClick={() => void cancelInput()}
            aria-label={t('common.close')}><X size={18}/></button>
        </div>
        <p>{providerBaseUrl}</p><p>{ui('reviewHint')}</p>
                <div className="apikey-fun-secret-input">
                  <input
                    aria-label={t('apiKeyFun.apiKeyLabel')}
                    id="relay-key-input"
                    ref={keyInput}
                    value={apiKey}
                    type={showApiKey ? 'text' : 'password'}
                    placeholder={t('apiKeyFun.relays.keyPlaceholder')}
                    autoComplete="off" spellCheck={false}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && currentKey && !queryingModels) setProbe(n => n + 1);
                    }}
                    onChange={(event) => {
                      setProbe(0);
                      setApiKey(event.target.value);
                      setUsageError(null);
                    }}
                  />
                  {apiKey && (
                    <button
                      type="button"
                      className="apikey-fun-icon-button copy-btn"
                      onClick={(e) => handleCopyToClipboard(apiKey, 'input', e)}
                      title={t('apiKeyFun.copyKey', '复制密钥')}
                    >
                      {copiedId === 'input' ? <CheckCircle2 size={16} className="success-icon" /> : <Copy size={16} />}
                    </button>
                  )}
                  {apiKey && (
                    <button type="button" className="apikey-fun-icon-button clear-btn"
                      onClick={startKeyInput} title={t('apiKeyFun.clearKey')}>
                      <X size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="apikey-fun-icon-button"
                    onClick={() => setShowApiKey((value) => !value)}
                    title={showApiKey ? t('apiKeyFun.hideKey', '隐藏') : t('apiKeyFun.showKey', '显示')}
                  >
                    {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

        {modelsError && <p className="relay-error" role="alert">{modelsError}</p>}
        {usageError && <p className="relay-error" role="alert">{usageError}</p>}
        {vaultWriteFailed && <p role="alert">{t('apiKeyFun.keyManager.vaultWriteFailed')}</p>}
        {check && <p role="status">HTTP {check.status} · {check.latencyMs} ms · {t('apiKeyFun.models.count',{count:check.models.length})}</p>}
        <footer>
          {testButton}
          <button className="btn btn-primary" type="button" disabled={!currentKey || queryingModels || authError}
            onClick={() => void handleSaveCurrentKey()}>
            <BookmarkPlus size={15}/>{currentSavedKey ? t('apiKeyFun.selectedKey') : t('apiKeyFun.keyManager.saveButton')}
          </button>
        </footer>
      </div>}
    </dialog>

    <dialog className="relay-dialog relay-drawer key-manager" ref={management} aria-label={keyTools}
      onCancel={e => { e.preventDefault(); if (editingId) handleCancelRename(); else setSelectedItem(undefined); }}>
      {selectedKey && <div className="relay-detail">
        <div className="relay-heading">
          <h2>{fullKeyLabel(selectedKey)}</h2>
          <button aria-label={t('common.close')} className="apikey-fun-icon-button" onClick={() => setSelectedItem(undefined)}><X size={18}/></button>
        </div>
        {editingId && <form className="relay-heading key-alias-editor" onSubmit={e => void handleSaveRename(selectedKey.id, e)}>
          <label><span>{t('apiKeyFun.keyManager.editAlias')}</span>
            <input autoFocus aria-label={t('apiKeyFun.keyManager.editAlias')} value={editNameValue}
            onChange={e => setEditNameValue(e.target.value)}/></label>
          <button className="btn btn-secondary" type="button" onClick={handleCancelRename}>{t('common.cancel')}</button>
          <button className="btn btn-primary" type="submit" disabled={!editNameValue.trim() || safeAlias(editNameValue, selectedKey.key) !== editNameValue.trim()}>{t('common.save')}</button>
        </form>}
        {vaultWriteFailed && <p role="alert">{t('apiKeyFun.keyManager.vaultWriteFailed')}</p>}
        <nav className="key-sections" aria-label={keyTools}>
          {([
            ['details', KeyRound, text('密钥详情', 'Key details')],
            ['usage', Wallet, text('额度统计', 'Usage')],
            ['apps', AppWindow, text('应用接入', 'Integrations')],
          ] as const).map(([id, Icon, label]) => <button type="button" key={id}
            aria-pressed={detailPane === id} onClick={() => {
              setShowApiKey(false);
              setDetailPane(id);
            }}>
            <Icon size={15}/>{label}
          </button>)}
        </nav>
        <section key={detailPane} className="key-section-content">
        {detailPane === 'details' && <>
        {!editingId && <div className="relay-heading">
          <strong>{t('apiKeyFun.apiKeyLabel')}</strong>
          <button className="btn btn-secondary" onClick={e => handleStartRename(selectedKey,e)}><Pencil size={14}/>{t('apiKeyFun.keyManager.editAlias')}</button>
        </div>}
        <div className="apikey-fun-secret-input">
          <input aria-label={t('apiKeyFun.apiKeyLabel')} readOnly value={selectedKey.key} type={showApiKey ? 'text' : 'password'}/>
          <button className="apikey-fun-icon-button" onClick={() => setShowApiKey(!showApiKey)}
            title={t(showApiKey ? 'apiKeyFun.hideKey' : 'apiKeyFun.showKey')}>
            {showApiKey ? <EyeOff size={16}/> : <Eye size={16}/>}
          </button>
          <button className="apikey-fun-icon-button" title={t('apiKeyFun.copyKey')}
            onClick={e => handleCopyToClipboard(selectedKey.key, selectedKey.id, e)}>
            {copiedId === selectedKey.id ? <CheckCircle2 size={16}/> : <Copy size={16}/>}
          </button>
        </div>
        <p>{t('apiKeyFun.keyManager.createdAt', { time: formatManagedKeyTime(selectedKey.createdAt) })}</p>
        <p>{providerBaseUrl}</p>
        {check && <p>HTTP {check.status} · {check.latencyMs} ms · {check.at} · {t('apiKeyFun.models.count',{count:check.models.length})}</p>}
        {modelsError && <p role="alert">{modelsError}</p>}
        {keyActionState[selectedKey.id]?.message && <p>{keyActionState[selectedKey.id].message}</p>}
        <footer>
          <button className="btn btn-danger" onClick={() => { deleteError.clear(); setPendingDeleteKey(selectedKey); }}>
            <Trash2 size={15}/>{t('apiKeyFun.keyManager.deleteButton')}
          </button>
        </footer>
        </>}
        {detailPane === 'usage' && <>
        {!usageType && <p>{text('当前站点未设置额度查询服务。可在模型供应商中查看或配置。', 'No usage service configured. Review the provider settings to set it up.')}</p>}
        <h3>{t('apiKeyFun.queryTitle')} · {usageType ? usageAt || '—' : text('未配置','Not configured')}</h3>
        {!usage && selectedKey.lastRemaining && <p>{t('apiKeyFun.keyManager.lastRemaining',{value:selectedKey.lastRemaining})}</p>}
        {usageError && <p role="status">{usageError}</p>}
          {usageType && <div className="apikey-fun-usage-grid">
            <div className={`apikey-fun-usage-card primary ${queryingUsage ? 'loading' : ''}`}>
              <span>{t('apiKeyFun.usage.remaining', '剩余额度')}</span>
              {queryingUsage ? (
                <div className="apikey-fun-skeleton-text" />
              ) : (
                <strong>{usagePrimaryValue(usage)}</strong>
              )}
            </div>
            <div className={`apikey-fun-usage-card ${queryingUsage ? 'loading' : ''}`}>
              <span>{t('apiKeyFun.usage.used', '已用额度')}</span>
              {queryingUsage ? (
                <div className="apikey-fun-skeleton-text" />
              ) : (
                <strong>{formatNumber(usage?.quotaUsed ?? usage?.totalCost, usage?.unit ?? '')}</strong>
              )}
            </div>
            <div className={`apikey-fun-usage-card ${queryingUsage ? 'loading' : ''}`}>
              <span>{t('apiKeyFun.usage.todayRequests', '今日请求')}</span>
              {queryingUsage ? (
                <div className="apikey-fun-skeleton-text" />
              ) : (
                <strong>{formatNumber(usage?.todayRequests)}</strong>
              )}
            </div>
            <div className={`apikey-fun-usage-card ${queryingUsage ? 'loading' : ''}`}>
              <span>{t('apiKeyFun.usage.todayTokens', '今日 Token')}</span>
              {queryingUsage ? (
                <div className="apikey-fun-skeleton-text" />
              ) : (
                <strong>{formatNumber(usage?.todayTotalTokens)}</strong>
              )}
            </div>
            <div className={`apikey-fun-usage-card ${queryingUsage ? 'loading' : ''}`}>
              <span>{t('apiKeyFun.usage.totalRequests', '总请求')}</span>
              {queryingUsage ? (
                <div className="apikey-fun-skeleton-text" />
              ) : (
                <strong>{formatNumber(usage?.totalRequests)}</strong>
              )}
            </div>
            <div className={`apikey-fun-usage-card ${queryingUsage ? 'loading' : ''}`}>
              <span>{t('apiKeyFun.usage.totalTokens', '总 Token')}</span>
              {queryingUsage ? (
                <div className="apikey-fun-skeleton-text" />
              ) : (
                <strong>{formatNumber(usage?.totalTotalTokens)}</strong>
              )}
            </div>
          </div>}

        <button className="btn btn-secondary" onClick={viewProvider}>{text('查看模型供应商','View model provider')}</button>
        </>}
        {detailPane === 'apps' && <>
            <p>{text('使用这把密钥配置客户端，保存前可核对模型与接口。', 'Review the models and endpoint before saving client settings.')}</p>
            {!canPrefillCurrentKey && <p role="status">{queryingModels ? t('apiKeyFun.models.loadingDesc') : text('请在中转站测试连接，读取模型列表后再接入。', 'Test the connection to load models before connecting a client.')}</p>}
            {currentSavedKey && <div className="relay-clients">
              <button className="btn btn-secondary" disabled={!canPrefillCurrentKey} onClick={() => void handleOpenKeyConfig(currentSavedKey, configuredModels)}>
                <Settings2 size={15} />{ui('config')}
              </button>
              {canShowTargetActions && (
                <div className="apikey-fun-target-actions">
                  {canAddCurrentKeyToGrok && (
                    <button
                      type="button"
                      className="btn apikey-fun-target-btn"
                      disabled={!canPrefillCurrentKey}
                      onClick={() => {
                        if (currentSavedKey) handlePrefillTarget('grok', currentSavedKey);
                      }}
                    >
                      <span>{t('apiKeyFun.keyManager.addToGrok', 'Add to Grok')}</span>
                    </button>
                  )}
                  {canAddCurrentKeyToGemini && (
                    <button
                      type="button"
                      className="btn apikey-fun-target-btn"
                      disabled={!canPrefillCurrentKey}
                      onClick={() => {
                        if (currentSavedKey) void handleOpenKeyConfig(currentSavedKey, geminiModels);
                      }}
                    >
                      <span>{t('apiKeyFun.keyManager.addToGeminiCli', '添加到 Gemini CLI')}</span>
                    </button>
                  )}
                  {canAddCurrentKeyToCodex && !matches.length && !inUse && (
                    <button
                      type="button"
                      className="btn apikey-fun-target-btn"
                      disabled={!canPrefillCurrentKey}
                      onClick={() => {
                        if (currentSavedKey) handlePrefillTarget('codex', currentSavedKey);
                      }}
                    >
                      <span>{t('apiKeyFun.keyManager.addToCodex', '添加到 Codex')}</span>
                    </button>
                  )}
                  {canAddCurrentKeyToClaude && (
                    <button
                      type="button"
                      className="btn apikey-fun-target-btn"
                      disabled={!canPrefillCurrentKey}
                      onClick={() => {
                        if (currentSavedKey) handlePrefillTarget('claude_desktop', currentSavedKey);
                      }}
                    >
                      <span>{t('apiKeyFun.keyManager.addToClaudeDesktop', '添加到 Claude')}</span>
                    </button>
                  )}
                  {canAddCurrentKeyToClaude && (
                    <button
                      type="button"
                      className="btn apikey-fun-target-btn"
                      disabled={!canPrefillCurrentKey}
                      onClick={() => {
                        if (currentSavedKey) handlePrefillTarget('claude_cli', currentSavedKey);
                      }}
                    >
                      <span>{t('apiKeyFun.keyManager.addToClaudeCli', '添加到 Claude CLI')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>}


        <button className="btn btn-secondary" onClick={viewProvider}>{text('查看模型供应商','View model provider')}</button>
        </>}
        </section>
      </div>}
    </dialog>
    <dialog ref={removal} className="relay-dialog" aria-label={t('common.delete')}
      onCancel={event => { event.preventDefault(); closeDeleteKeyDialog(); }}>
      {pendingDeleteKey && <div className="relay-detail">
        <h2>{t('common.delete')}</h2>
        <p>{t('apiKeyFun.keyManager.deleteConfirm', { name:fullKeyLabel(pendingDeleteKey) })}</p>
        <ModalErrorMessage message={deleteError.message} scrollKey={deleteError.scrollKey} position="bottom"/>
        <footer>
          <button autoFocus className="btn btn-secondary" disabled={deletingKey} onClick={closeDeleteKeyDialog}>{t('common.cancel')}</button>
          <button className="btn btn-danger" disabled={deletingKey} onClick={() => void handleDeleteManagedKey()}>
            {deletingKey ? t('common.processing') : t('common.delete')}
          </button>
        </footer>
      </div>}
    </dialog>
      {configKey && (
        <ApiKeyFunKeyConfigModal
          keyName={fullKeyLabel(configKey)}
          apiKey={configKey.key}
          customRelay={builtin ? undefined : { ...relay, codex: { ...relay.codex, model: configKey.defaultModel || relay.codex?.model } }}
          models={configModels}
          modelsLoading={configModelsLoading}
          onClose={() => setConfigKey(null)}
        />
      )}
  </>;
}
