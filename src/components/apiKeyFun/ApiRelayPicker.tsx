import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ask } from '@tauri-apps/plugin-dialog';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Activity, CheckCircle2, Ellipsis, FileInput, Globe2, Network, Pencil, Plus, Trash2, UserRound, X, Search } from 'lucide-react';
import { containsWithScrollbar } from '../../utils/scrollbarContainment';
import { matchingSites, maskedSuffix, mergeRelay, type MergeChoice } from './relayWorkspace';
import { selectCodexDestination, selectProviderDestination } from '../layout/relayNavigation';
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
  const { t, i18n } = useTranslation();
  const tx = (zh:string, en:string) => i18n.language.startsWith('zh') ? zh : en;
  const [choice, setChoice] = useState<MergeChoice>();
  const [existingId, setExistingId] = useState('');
  const [dirty, setDirty] = useState(false);
  const ui = (key: string) => t('apiKeyFun.relayUI.' + key);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [focusStation, setFocusStation] = useState(false);
  const [editor, setEditor] = useState<Mode | null>(null);
  const [draft, setDraft] = useState(makeDraft);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [check, setCheck] = useState<RelayCheck>();
  const editing = editor === 'edit';
  const locked = editing && relay && vault?.keys.some(key => belongsToRelay(key, relay.id));
  const custom = relay && relay.id !== BUILTIN_RELAY_ID;
  const duplicates = editing ? [] : matchingSites(vault?.relays ?? [], draft.baseUrl);
  const target = duplicates.find(item => item.id === existingId) ?? duplicates[0];
  const merging = !!target && (choice === 'key' || choice === 'update');
  const open = (mode: Mode | null) => {
    setChoice(undefined);
    setExistingId('');
    setDirty(false);
    setError('');
    setCheck(undefined);
    setText('');
    setDraft(makeDraft(mode === 'edit' ? relay : undefined));
    setEditor(mode);
  };
  async function dismiss() {
    if (!busy && (!dirty || await ask(tx('放弃未保存的更改？', 'Discard unsaved changes?'), {
      kind:'warning', okLabel:tx('放弃','Discard'), cancelLabel:tx('继续编辑','Keep editing'),
    }))) open(null);
  }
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
        : String(cause).includes('duplicate_key') ? tx('此站点已有这把密钥。', 'This key already exists at the relay.')
        : String(cause).includes('relay_has_saved_keys') ? t('apiKeyFun.relays.endpointsLocked')
        : t('apiKeyFun.keyManager.vaultWriteFailed'));
    } finally {
      setBusy(false);
    }
  };

  function selectRelay(id: string) {
    if (busy || !vault) return;
    setFocusStation(true);
    if (id === relay?.id) return;
    void run(() => updateApiKeyFunVault(data => {
      if (id !== BUILTIN_RELAY_ID && !data.relays.some(item => item.id === id)) throw new Error('relay_missing');
      return { ...data, activeRelayId: id };
    }));
  }

  const removeRelay = () => void run(async () => {
    setFocusStation(true);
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
    open(null);
  });

  function parse(input: string) {
    return run(async () => {
      const result = await parseRelayToml(input);
      setDraft({ ...makeDraft(), name: result.name, baseUrl: result.baseUrl, apiKey: result.apiKey ?? '',
        model: result.codex.model ?? '', codex: result.codex });
      setText('');
      setDirty(true);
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
        return mergeRelay(data, next, key, target ? choice : undefined, target?.id);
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
          if (key === 'baseUrl') { setChoice(undefined); setExistingId(''); }
          setCheck(undefined);
          setError('');
          setDraft({ ...draft, [key]: e.target.value,
            ...(key === 'baseUrl' && draft.codex ? { codex: { ...draft.codex, catalogUrl: undefined, actorHeader: undefined } } : {}) });
        }} />
    </label>;
  }

  const [query, setQuery] = useState('');
  const stations = options.filter(site => (site.name + ' ' + site.baseUrl).toLowerCase().includes(query.trim().toLowerCase()));
  const currentIndex = options.findIndex(site => site.id === relay?.id);
  const menuLabel = tx('中转站操作', 'Relay actions') + ' · ' + relay?.name;
  useEffect(() => {
    setQuery('');
    setMenuOpen(false);
    const frame = requestAnimationFrame(() => list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'}));
    return () => cancelAnimationFrame(frame);
  }, [relay?.id]);
  useLayoutEffect(() => {
    if (!focusStation || busy || editor) return;
    const active = list.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    if (relay && !active && query) { setQuery(''); return; }
    (active ?? addButton.current)?.focus();
    setFocusStation(false);
  }, [focusStation, busy, editor, relay, query]);

  function closeMenu() {
    setMenuOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    const panel = menu.current;
    const button = trigger.current;
    if (!menuOpen || !panel || !button) return;
    const position = () => {
      const rect = button.getBoundingClientRect();
      panel.style.left = Math.max(8, Math.min(rect.right + 6, window.innerWidth - panel.offsetWidth - 8)) + 'px';
      panel.style.top = Math.max(8, Math.min(rect.top, window.innerHeight - panel.offsetHeight - 8)) + 'px';
    };
    position();
    panel.querySelector('button')?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      const target = event.target as Node;
      if (!button.contains(target) && !containsWithScrollbar(panel, target)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('resize', position);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('resize', position);
    };
  }, [menuOpen]);

  function goToAccounts(providers = false) {
    if (providers && relay) selectProviderDestination(relay.baseUrl);
    else selectCodexDestination('overview');
    window.dispatchEvent(new CustomEvent('app-request-navigate', {detail:'codex'}));
  }

  return <>
    <aside className="relay-stations relay-surface">
      <div className="relay-row-head">
        <h2>{tx('中转站', 'Relays')}</h2>
        <span className="relay-counter">{String(options.length).padStart(2,'0')}</span>
        <button className="apikey-fun-icon-button" title={ui('import')} aria-label={ui('import')}
          disabled={!vault || busy} onClick={() => open('import')}><FileInput size={17}/></button>
        <button ref={addButton} className="apikey-fun-icon-button" title={t('apiKeyFun.relays.add')} aria-label={t('apiKeyFun.relays.add')}
          disabled={!vault || busy} onClick={() => open('add')}><Plus size={18}/></button>
      </div>
      {options.length > 0 && <label className="relay-search">
        <Search size={15}/>
        <input type="search" aria-label={ui('findSite')} placeholder={ui('findSite')} value={query}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !stations.length) return;
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              list.current?.querySelector<HTMLButtonElement>('[aria-pressed]')?.focus();
            }
            if (event.key === 'Enter') selectRelay(stations[0].id);
          }}
          onChange={event => setQuery(event.target.value)}/>
      </label>}
      <div className="relay-stops" ref={list} onScroll={() => { if (menuOpen) closeMenu(); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || busy) return;
          if (menuOpen && event.key === 'Tab') {
            setMenuOpen(false);
          } else if (menuOpen && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeMenu();
          } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            if (!menuOpen && event.target === trigger.current) { setMenuOpen(true); return; }
            const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(
              menuOpen ? '[role=menuitem]' : '[aria-pressed]'));
            const current = buttons.indexOf(event.target as HTMLButtonElement);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
              : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
            buttons[next]?.focus();
          }
        }}>
        {stations.map((site, index) => {
          const active = site.id === relay?.id;
          const Icon = index % 2 ? Network : Globe2;
          return <div key={site.id} className="relay-stop" data-tone={index % 3}
            onContextMenu={event => {
              if (!active || busy || menuOpen) return;
              event.preventDefault();
              setMenuOpen(true);
            }}
            onKeyDown={event => {
              if (active && (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10')) {
                event.preventDefault();
                setMenuOpen(true);
              }
            }}>
            <button type="button" title={site.baseUrl} aria-pressed={active} disabled={!vault || busy}
              aria-keyshortcuts={active ? 'Shift+F10' : undefined}
              onClick={() => selectRelay(site.id)}>
              <Icon size={18}/>
              <span><b>{site.name}</b><small>{site.baseUrl.replace(/^https?:\/\//i, '')}</small></span>
            </button>
            {active && <button ref={trigger} type="button" className="apikey-fun-icon-button" disabled={busy}
              title={menuLabel + ' (Shift+F10)'} aria-label={menuLabel} aria-haspopup="menu"
              aria-expanded={menuOpen} aria-controls={menuOpen ? menuId : undefined}
              onClick={() => setMenuOpen(value => !value)}><Ellipsis size={17}/></button>}
            {active && menuOpen && <div id={menuId} ref={menu} className="relay-site-menu"
              role="menu" aria-label={menuLabel} onClick={event => {
                if ((event.target as Element).closest('button')) closeMenu();
              }}>
              <p><b>{site.name}</b><small>{site.baseUrl}</small></p>
              {options.length > 1 && <>
                <button type="button" role="menuitem" tabIndex={-1}
                  onClick={() => selectRelay(options[(currentIndex - 1 + options.length) % options.length].id)}>
                  <ArrowUp size={15}/>{ui('previousRelay')}
                </button>
                <button type="button" role="menuitem" tabIndex={-1}
                  onClick={() => selectRelay(options[(currentIndex + 1) % options.length].id)}>
                  <ArrowDown size={15}/>{ui('nextRelay')}
                </button>
              </>}
              {custom && <button type="button" role="menuitem" tabIndex={-1} onClick={() => open('edit')}>
                <Pencil size={15}/>{t('apiKeyFun.relays.edit')}
              </button>}
              <button type="button" role="menuitem" tabIndex={-1} onClick={() => goToAccounts(true)}>
                <Network size={15}/>{tx('查看模型供应商', 'View model provider')}
              </button>
              {custom && <button type="button" role="menuitem" tabIndex={-1} onClick={removeRelay} className="relay-site-remove">
                <Trash2 size={15}/>{t('apiKeyFun.relays.delete')}
              </button>}
            </div>}
          </div>;
        })}
        {!stations.length && query && <p>{ui('noMatch')}</p>}
      </div>
      {error && !editor && <p className="apikey-fun-message error" role="alert">{error}</p>}
      <button className="btn btn-secondary" onClick={() => goToAccounts()}>
        <UserRound size={16}/>{tx('使用官方账号','Official accounts')}
      </button>
    </aside>
    {!relay && vault && <div className="relay-welcome relay-surface">
      <Network size={34}/><h2>{ui('welcome')}</h2><p>{ui('welcomeHint')}</p>
      <div className="relay-heading">
        <button className="btn btn-primary" onClick={() => open('import')}><FileInput size={16}/>{ui('import')}</button>
        <button className="btn btn-secondary" onClick={() => open('add')}><Plus size={16}/>{t('apiKeyFun.relays.add')}</button>
      </div>
    </div>}
    <dialog ref={dialog} className="relay-dialog relay-drawer" aria-labelledby="relay-dialog-title"
      onCancel={e => { e.preventDefault(); void dismiss(); }}>
      {editor && <form onSubmit={submit} onChange={() => setDirty(true)}>
        <header className="relay-heading">
          <h2 id="relay-dialog-title">{editor === 'import' ? ui('import') : editor === 'review' ? ui('review')
            : t(editing ? 'apiKeyFun.relays.edit' : 'apiKeyFun.relays.add')}</h2>
          <button type="button" className="apikey-fun-icon-button" disabled={busy} onClick={() => void dismiss()}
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
          {editor === 'review' && draft.apiKey && <p>{t('apiKeyFun.apiKeyLabel')} · {maskedSuffix(draft.apiKey)}</p>}
          {target && <div className="relay-merge">
            <b>{tx('已有相同接口', 'Endpoint already exists')} · {target.name}</b>
            {duplicates.length > 1 && <select aria-label={t('apiKeyFun.relays.current')} value={target.id}
              onChange={e => { setExistingId(e.target.value); setChoice(undefined); }}>
              {duplicates.map(site => <option value={site.id} key={site.id}>{site.name}</option>)}
            </select>}
            <select required aria-label={tx('重复站点处理方式','Duplicate relay action')} value={choice ?? ''}
              onChange={e => setChoice(e.target.value as MergeChoice)}>
              <option value="" disabled>{tx('请选择如何保存', 'Choose how to save')}</option>
              <option value="key">{tx('仅新增密钥', 'Add key only')}</option>
              <option value="update">{tx('更新名称与 Codex 配置，保留旧密钥', 'Update name and Codex config, keep existing keys')}</option>
              <option value="create">{tx('另建中转站', 'Create separate relay')}</option>
            </select>
            {choice === 'update' && <p>{tx('将影响此站点下的所有密钥。保留现有额度与其他客户端接口。', 'Affects all keys at this site. Keeps existing usage and other client endpoints.')}</p>}
          </div>}
          {draft.codex && <div className="relay-meta">
            <span>{draft.codex.wireApi ?? 'responses'}</span>
            {draft.codex.reviewModel && <span>{ui('reviewModel')} · {draft.codex.reviewModel}</span>}
            {draft.codex.actorHeader && <span>{draft.codex.actorHeader}</span>}
            {draft.codex.catalogUrl && <code>{draft.codex.catalogUrl}</code>}
          </div>}
          {draft.baseUrl.startsWith('http://') && <p>{ui('http')}</p>}
          {!merging && <details open={editing || undefined}>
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
          </details>}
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
            onClick={() => editor === 'review' ? open('import') : void dismiss()}>
            {editor === 'review' ? ui('again') : t('common.cancel')}
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy || (editor === 'import' && !text.trim()) || (!!target && (!choice || (choice === 'key' && !draft.apiKey.trim())))}>
            {busy ? t('common.loading') : editor === 'import' ? ui('parse') : editing ? t('common.save') : tx('保存并查看', 'Save and view')}
          </button>
        </footer>
      </form>}
    </dialog>
  </>;
}
