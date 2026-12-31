import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { CornerDownLeft, KeyRound, Network, Search } from 'lucide-react';
import { topModal } from '../../hooks/modalStack';
import { usePrivacyMode } from '../../hooks/usePrivacyMode';
import { maskSensitiveValue } from '../../utils/privacy';
import { subscribeApiKeyFunVault } from '../../services/apiKeyFunVault';
import { relaySearchIndex, selectRelayDestination, type RelaySearchItem } from './relayNavigation';
import { matchNavigation, type NavigationGroup } from './navigationSearch';
import './QuickNavigation.css';

export interface Destination {
  id: string;
  label: string;
  icon: ReactNode;
  note?: string;
  keywords?: string;
  group?: NavigationGroup;
  open: () => void;
}

interface QuickNavigationProps {
  expanded: boolean;
  onOpenRelay?: () => void;
  destinations: Destination[];
}

export function QuickNavigation({ expanded, destinations, onOpenRelay }: QuickNavigationProps) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const [visible, setVisible] = useState(false);
  const [relays, setRelays] = useState<RelaySearchItem[]>([]);
  const includeRelays = Boolean(onOpenRelay);
  const legacyLabel = zh ? '原有中转站' : 'Legacy relay';
  const masked = usePrivacyMode();
  useEffect(() => {
    if (!visible || !includeRelays) return;
    return subscribeApiKeyFunVault(data => {
      setRelays(relaySearchIndex(data, legacyLabel, text => maskSensitiveValue(text, masked)));
    });
  }, [visible, includeRelays, legacyLabel, masked]);
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [group, setGroup] = useState<NavigationGroup>();
  const categories = [
    { id: undefined, label: zh ? '全部' : 'All' },
    { id: 'tools', label: zh ? '功能' : 'Actions' },
    { id: 'platforms', label: zh ? '平台' : 'Platforms' },
    ...(includeRelays ? [{ id: 'relays' as const, label: t('nav.apiRelay') }] : []),
  ] as const;
  const shortcut = /mac/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  const label = t('nav.quickJump');
  const term = query.trim().toLowerCase();
  const placeholder = includeRelays
    ? (zh ? '搜索平台、站点、密钥别名或默认模型…' : 'Search platforms, relays, key names or default models…')
    : t('nav.findPage');
  const relayItems: Destination[] = !includeRelays ? [] : relays.map((target, i) => ({
    id: 'jump-relay-' + i,
    group: 'relays',
    icon: target.keyId ? <KeyRound /> : <Network />,
    label: target.label,
    note: target.note || t('nav.apiRelay'),
    keywords: target.keyId ? 'key 密钥' : 'relay 中转站',
    open: () => {
      selectRelayDestination(target);
      onOpenRelay?.();
    },
  }));
  const results = matchNavigation([...destinations, ...relayItems], term, group);
  function selectGroup(value?: NavigationGroup) {
    setGroup(value);
    setIndex(0);
    document.getElementById(listId)?.scrollTo(0, 0);
    input.current?.focus();
  }
  const active = Math.min(index, results.length - 1);

  function show() {
    setVisible(true);
    dialog.current?.showModal();
    document.getElementById(listId)?.scrollTo(0, 0);
    input.current?.focus();
  }

  useEffect(() => {
    function shortcutHandler(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey
        || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      if (!dialog.current?.open && (topModal(window) || document.querySelector('dialog[open], [aria-modal="true"], .modal-overlay'))) return;
      event.preventDefault();
      if (event.repeat) return;
      if (dialog.current?.open) dialog.current.close();
      else show();
    }
    window.addEventListener('keydown', shortcutHandler);
    return () => window.removeEventListener('keydown', shortcutHandler);
  }, [listId]);

  useEffect(() => {
    if (dialog.current?.open) {
      document.getElementById(listId + '-' + active)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, listId, term, visible]);

  function choose(destination: Destination) {
    dialog.current?.close();
    destination.open();
  }

  return <>
    <button type="button" className="nav-item quick-jump-trigger" title={label + ' · ' + shortcut}
      aria-label={label} aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" onClick={show}>
      <Search size={16} />
      {expanded && <><span className="nav-item-text">{label}</span><kbd>{shortcut}</kbd></>}
    </button>
    {createPortal(
      <dialog className="quick-jump" ref={dialog} aria-label={label}
        onClose={() => { setQuery(''); setIndex(0); setVisible(false); setRelays([]); setGroup(undefined); }}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="quick-jump-input">
          <Search size={18} />
          <input ref={input} value={query} placeholder={placeholder} autoComplete="off"
            role="combobox" aria-label={placeholder} aria-controls={listId}
            aria-expanded="true" aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
            onChange={event => { setQuery(event.target.value); setIndex(0); }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if ((event.ctrlKey || event.metaKey) && /^[1-4]$/.test(event.key)) {
                const category = categories[Number(event.key) - 1];
                if (category) {
                  event.preventDefault();
                  selectGroup(category.id);
                }
                return;
              }
              if (!results.length) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                if (!event.repeat) choose(results[active]);
              } else if (event.ctrlKey && (event.key === 'Home' || event.key === 'End')) {
                event.preventDefault();
                setIndex(event.key === 'Home' ? 0 : results.length - 1);
              } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setIndex((active + step + results.length) % results.length);
              }
            }} />
          <button type="button" aria-label={t('common.close')} onClick={() => dialog.current?.close()}>Esc</button>
        </div>
        <div className="jump-scopes" role="group" aria-label={zh ? '搜索范围' : 'Search scope'}>
          {categories.map((category, i) => <button key={category.id ?? 'all'} type="button"
            aria-pressed={group === category.id}
            title={category.label + ' · ' + shortcut.replace('K', String(i + 1))}
            onClick={() => selectGroup(category.id)}>
            {category.label}
          </button>)}
          <small aria-live="polite">{zh ? results.length + ' 项' : results.length + ' results'}</small>
        </div>
        <div className="quick-jump-list" id={listId} role="listbox" aria-label={label}>
          {results.map((item, i) => (
            <div key={item.id} role="option" id={listId + '-' + i} aria-selected={i === active}
              onMouseMove={() => setIndex(i)} onClick={() => choose(item)}>
              {item.icon}<span>{item.label}</span>{item.note && <small>{item.note}</small>}{i === active && <CornerDownLeft size={15} />}
            </div>
          ))}
        </div>
        {!results.length && <div className="jump-empty" role="status">
          {t('apiKeyFun.relayUI.noMatch')}
          <button type="button" onClick={() => { if (!group) setQuery(''); selectGroup(); }}>
            {group ? (zh ? '在全部中搜索' : 'Search all') : (zh ? '清空搜索' : 'Clear search')}
          </button>
        </div>}
        {includeRelays && <div className="quick-jump-guide">
          <span>{zh ? '仅定位配置，不切换账号' : 'Opens the selected view without switching accounts'}</span>
          <kbd>↑ ↓</kbd><kbd>Enter</kbd>
        </div>}
      </dialog>, document.body,
    )}
  </>;
}
