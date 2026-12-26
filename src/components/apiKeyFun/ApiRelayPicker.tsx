import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ask } from '@tauri-apps/plugin-dialog';
import { useTranslation } from 'react-i18next';
import { OrbitMotion, OrbitScene } from '../layout/OrbitScene';
import { ChevronLeft, ChevronRight, Activity, CheckCircle2, FileInput, Globe2, Network, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Search } from 'lucide-react';
import { updateApiKeyFunVault, type ApiKeyFunVaultData } from '../../services/apiKeyFunVault';
import { checkApiRelay, parseRelayToml, relayError, type RelayCheck } from '../../services/apiRelay';
import {
  belongsToRelay, BUILTIN_RELAY_ID, normalizeRelayEndpoint, relayEndpointsChanged,
  type ApiRelayProfile, type RelayCodex,
} from '../../utils/apiRelayProfiles';

type Mode = 'add' | 'edit' | 'import' | 'review';

function makeDraft(relay?: ApiRelayProfile) {
  return {
    name: relay?.name ?? '', baseUrl: relay?.baseUrl ?? '',
    anthropicBaseUrl: relay?.anthropicBaseUrl ?? '', geminiBaseUrl: relay?.geminiBaseUrl ?? '',
    usageType: relay?.usageType ?? '', apiKey: '', model: relay?.codex?.model ?? '',
    codex: relay?.codex as RelayCodex | undefined,
  };
}

interface Props {
  vault?: ApiKeyFunVaultData;
  relay?: ApiRelayProfile;
  options: ApiRelayProfile[];
}

export function ApiRelayPicker({ vault, relay, options }: Props) {
  const { t } = useTranslation();
  const ui = (key: string) => t('apiKeyFun.relayUI.' + key);
  const dialog = useRef<HTMLDialogElement>(null);
  const [editor, setEditor] = useState<Mode | null>(null);
  const [draft, setDraft] = useState(makeDraft);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [check, setCheck] = useState<RelayCheck>();
  const editing = editor === 'edit';
  const locked = editing && relay && vault?.keys.some(key => belongsToRelay(key, relay.id));
  const custom = relay && relay.id !== BUILTIN_RELAY_ID;
  const open = (mode: Mode | null) => {
    setError('');
    setCheck(undefined);
    setText('');
    setDraft(makeDraft(mode === 'edit' ? relay : undefined));
    setEditor(mode);
  };
  useEffect(() => {
    if (editor && !dialog.current?.open) dialog.current?.showModal();
    if (!editor) dialog.current?.close();
  }, [editor]);

  const run = async (operation: () => Promise<void>, diagnostic = false) => {
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (cause) {
      setError(diagnostic ? relayError(cause, t)
        : String(cause).includes('relay_has_saved_keys') ? t('apiKeyFun.relays.endpointsLocked')
        : t('apiKeyFun.keyManager.vaultWriteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const selectRelay = (id: string) => void run(() => updateApiKeyFunVault(data => {
    if (id !== BUILTIN_RELAY_ID && !data.relays.some(item => item.id === id)) throw new Error('relay_missing');
    return id === relay?.id ? data : { ...data, activeRelayId: id };
  }));

  const removeRelay = () => void run(async () => {
    if (!relay || !custom || !await ask(t('apiKeyFun.relays.deleteConfirm', { name: relay.name }), {
      title: t('apiKeyFun.relays.delete'), kind: 'warning',
    })) return;
    await updateApiKeyFunVault(data => {
      const relays = data.relays.filter(item => item.id !== relay.id);
      return {
        ...data, relays,
        activeRelayId: data.activeRelayId === relay.id ? relays[0]?.id ?? null : data.activeRelayId,
        keys: data.keys.filter(key => !belongsToRelay(key, relay.id)),
      };
    });
  });

  function parse(input: string) {
    return run(async () => {
      const result = await parseRelayToml(input);
      setDraft({ ...makeDraft(), name: result.name, baseUrl: result.baseUrl, apiKey: result.apiKey ?? '',
        model: result.codex.model ?? '', codex: result.codex });
      setText('');
      setEditor('review');
    }, true);
  }

  function profile(): ApiRelayProfile {
    const baseUrl = normalizeRelayEndpoint(draft.baseUrl);
    const catalog = draft.codex?.catalogUrl;
    if (catalog && new URL(catalog).origin !== new URL(baseUrl).origin) throw new Error('origin');
    return {
      id: editing && relay ? relay.id : crypto.randomUUID(),
      name: draft.name.trim(),
      baseUrl,
      anthropicBaseUrl: draft.anthropicBaseUrl.trim() ? normalizeRelayEndpoint(draft.anthropicBaseUrl) : undefined,
      geminiBaseUrl: draft.geminiBaseUrl.trim() ? normalizeRelayEndpoint(draft.geminiBaseUrl) : undefined,
      usageType: draft.usageType === 'new_api' || draft.usageType === 'sub2api' ? draft.usageType : undefined,
      codex: { ...draft.codex, model: draft.model.trim() || undefined },
    };
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (editor === 'import') { void parse(text); return; }
    if (!draft.name.trim()) { setError(t('apiKeyFun.relays.nameRequired')); return; }
    let next: ApiRelayProfile;
    try { next = profile(); } catch (cause) {
      setError(String(cause).includes('origin') ? ui('origin') : t('apiKeyFun.relays.invalidEndpoint'));
      return;
    }
    const key = draft.apiKey.trim();
    if (key && !/^[!-~]+$/.test(key)) { setError(ui('key')); return; }
    void run(async () => {
      await updateApiKeyFunVault(data => {
        if (editing) {
          const before = data.relays.find(item => item.id === next.id);
          if (!before) throw new Error('relay_missing');
          if (relayEndpointsChanged(before, next) && data.keys.some(k => belongsToRelay(k, next.id))) {
            throw new Error('relay_has_saved_keys');
          }
          return { ...data, relays: data.relays.map(item => item.id === next.id ? next : item) };
        }
        const now = Date.now();
        const keys = key ? [{
          id: crypto.randomUUID(), key, relayId: next.id,
          name: key.length > 10 ? key.slice(0, 5) + '••••' + key.slice(-4) : '••••',
          createdAt: now, lastUsedAt: now,
        }, ...data.keys] : data.keys;
        return { ...data, keys, relays: [...data.relays, next], activeRelayId: next.id };
      });
      open(null);
    });
  }

  function field(key: 'name' | 'baseUrl' | 'apiKey' | 'model' | 'anthropicBaseUrl' | 'geminiBaseUrl',
    label: string, placeholder = '') {
    const url = key.endsWith('Url');
    return <label className="apikey-fun-field">
      <span>{label}</span>
      <input type={url ? 'url' : key === 'apiKey' ? 'password' : 'text'} value={draft[key]}
        placeholder={placeholder} disabled={busy || (url && locked)}
        required={key === 'name' || key === 'baseUrl'} autoComplete="off" spellCheck={false}
        onChange={e => {
          setCheck(undefined);
          setError('');
          setDraft({ ...draft, [key]: e.target.value,
            ...(key === 'baseUrl' && draft.codex ? { codex: { ...draft.codex, catalogUrl: undefined, actorHeader: undefined } } : {}) });
        }} />
    </label>;
  }

  const [query, setQuery] = useState('');
  const stations = options.filter(site => (site.name + ' ' + site.baseUrl).toLowerCase().includes(query.trim().toLowerCase()));
  const channel = options.findIndex(entry => entry.id === relay?.id);
  const step = (by: number) => selectRelay(options[(channel + by + options.length) % options.length].id);

  return <section className="apikey-fun-relay-panel">
    <aside className="flight-stations">
      <div className="flight-banner orbit-stage">
        <OrbitScene variant={Math.max(0, channel)}/>
        <OrbitMotion/>
        <h1>{ui('title')} <small>{options.length}</small></h1>
      </div>
      {options.length > 0 && <label className="relay-search">
        <Search size={15}/>
        <input type="search" aria-label={ui('findSite')} placeholder={ui('findSite')} value={query}
          onChange={event => setQuery(event.target.value)}/>
      </label>}
      <div className="flight-stops">
        {stations.map(site => <button type="button" key={site.id} title={site.baseUrl}
          aria-pressed={site.id === relay?.id} disabled={!vault || busy}
          onClick={() => selectRelay(site.id)}>
          <i aria-hidden="true"/>
          <span><b>{site.name}</b><small>{site.baseUrl.replace(/^https?:\/\//i, '')}</small></span>
          {site.id === relay?.id && <ChevronRight size={17}/>}
        </button>)}
        {!stations.length && query && <p>{ui('noMatch')}</p>}
      </div>
      <div className="flight-add">
        <button className="btn btn-primary" disabled={!vault || busy} onClick={() => open('add')}>
          <Plus size={16} />{t('apiKeyFun.relays.add')}
        </button>
        <button className="btn btn-secondary" disabled={!vault || busy} onClick={() => open('import')}>
          <FileInput size={16} />{ui('import')}
        </button>
      </div>
      {error && !editor && <p className="apikey-fun-message error" role="alert">{error}</p>}
    </aside>
    {relay ? <div className="flight-site">
      <div className="flight-site-title" key={relay.id}>
        <Globe2 size={24}/>
        <h1>{relay.name}</h1>
        <code title={relay.baseUrl}>{relay.baseUrl}</code>
      </div>
      {options.length > 1 && <div className="orbit-stepper">
        <button disabled={!vault || busy} title={ui('previousRelay')} onClick={() => step(-1)}><ChevronLeft size={17}/></button>
        <span aria-live="polite">{String(channel + 1).padStart(2,'0')} / {String(options.length).padStart(2,'0')}</span>
        <button disabled={!vault || busy} title={ui('nextRelay')} onClick={() => step(1)}><ChevronRight size={17}/></button>
      </div>}
      {custom && <div className="relay-tools">
        <button className="apikey-fun-icon-button" disabled={busy} title={t('apiKeyFun.relays.edit')}
          onClick={() => open('edit')}><Pencil size={16} /></button>
        <button className="apikey-fun-icon-button clear-btn" disabled={busy} title={t('apiKeyFun.relays.delete')}
          onClick={removeRelay}><Trash2 size={16} /></button>
      </div>}
    </div> : vault && <div className="relay-welcome orbit-stage">
      <OrbitScene /><OrbitMotion />
      <Network size={34} /><h2>{ui('welcome')}</h2><p>{ui('welcomeHint')}</p>
      <button className="btn" onClick={() => open('import')}><FileInput size={16} />{ui('paste')}</button>
    </div>}
    <dialog ref={dialog} className="relay-dialog" aria-labelledby="relay-dialog-title"
      onCancel={e => { e.preventDefault(); if (!busy) open(null); }}>
      {editor && <form onSubmit={submit}>
        <header className="relay-heading">
          <h2 id="relay-dialog-title">{editor === 'import' ? ui('import') : editor === 'review' ? ui('review')
            : t(editing ? 'apiKeyFun.relays.edit' : 'apiKeyFun.relays.add')}</h2>
          <button type="button" className="apikey-fun-icon-button" disabled={busy} onClick={() => open(null)}
            aria-label={t('common.cancel')}><X size={18} /></button>
        </header>
        {editor === 'import' ? <>
          <p>{ui('privacy')}</p>
          <textarea autoFocus autoComplete="off" spellCheck={false} aria-label="config.toml" value={text}
            placeholder={ui('paste')} disabled={busy} onChange={e => { setText(e.target.value); setError(''); }} />
          <label className="relay-file">{ui('file')}
            <input type="file" accept=".toml,.txt" disabled={busy} onChange={async e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              if (file.size > 524288) { setError(ui('large')); return; }
              setBusy(true);
              try { await parse(await file.text()); }
              catch { setError(ui('failed')); } finally { setBusy(false); }
            }} />
          </label>
        </> : <>
          {editor === 'review' && <p>{ui('reviewHint')}</p>}
          <div className="apikey-fun-relay-fields">
            {field('name', t('apiKeyFun.relays.name'))}
            {field('model', ui('defaultModel'), 'gpt-…')}
          </div>
          {field('baseUrl', t('apiKeyFun.relays.openaiUrl'), 'https://example.com/v1')}
          {!editing && field('apiKey', ui('optionalKey'), 'sk-…')}
          {draft.codex && <div className="relay-meta">
            <span>{draft.codex.wireApi ?? 'responses'}</span>
            {draft.codex.reviewModel && <span>{ui('reviewModel')} · {draft.codex.reviewModel}</span>}
            {draft.codex.actorHeader && <span>{draft.codex.actorHeader}</span>}
            {draft.codex.catalogUrl && <code>{draft.codex.catalogUrl}</code>}
          </div>}
          {draft.baseUrl.startsWith('http://') && <p>{ui('http')}</p>}
          <details open={editing || undefined}>
            <summary>{ui('advanced')}</summary>
            <div className="apikey-fun-relay-fields">
              {field('anthropicBaseUrl', t('apiKeyFun.relays.anthropicUrl'))}
              {field('geminiBaseUrl', t('apiKeyFun.relays.geminiUrl'))}
              <label className="apikey-fun-field">
                <span>{t('apiKeyFun.relays.usage')}</span>
                <select aria-label={t('apiKeyFun.relays.usage')} value={draft.usageType} disabled={busy}
                  onChange={e => setDraft({ ...draft, usageType: e.target.value })}>
                  <option value="">{t('apiKeyFun.relays.usageOff')}</option>
                  <option value="sub2api">Sub2API</option><option value="new_api">New API</option>
                </select>
              </label>
            </div>
            {locked && <p>{t('apiKeyFun.relays.endpointsLocked')}</p>}
          </details>
        </>}
        {check && <div className="relay-result ok" role="status"><CheckCircle2 size={15} />
          HTTP {check.status} · {check.latencyMs} ms · {t('apiKeyFun.models.count', { count: check.models.length })}
        </div>}
        {error && <div className="relay-result bad" role="alert">{error}</div>}
        <footer>
          {!editing && editor !== 'import' && <button className="btn" type="button"
            disabled={busy || !draft.apiKey.trim() || !draft.baseUrl.trim()} onClick={() => void run(async () => {
              setCheck(undefined);
              let candidate;
              try { candidate = profile(); } catch { throw 'endpoint'; }
              setCheck(await checkApiRelay(candidate, draft.apiKey.trim()));
            }, true)}><Activity size={15} />{ui('test')}</button>}
          <button className="btn" type="button" disabled={busy}
            onClick={() => open(editor === 'review' ? 'import' : null)}>
            {editor === 'review' ? ui('again') : t('common.cancel')}
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy || (editor === 'import' && !text.trim())}>
            {busy ? t('common.loading') : editor === 'import' ? ui('parse') : editing ? t('common.save') : ui('save')}
          </button>
        </footer>
      </form>}
    </dialog>
  </section>;
}
