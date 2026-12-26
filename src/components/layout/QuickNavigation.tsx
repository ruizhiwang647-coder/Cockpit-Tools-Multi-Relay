import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { CornerDownLeft, Search } from 'lucide-react';
import { topModal } from '../../hooks/modalStack';
import './QuickNavigation.css';

interface Destination {
  id: string;
  label: string;
  icon: ReactNode;
  keywords?: string;
  open: () => void;
}

interface QuickNavigationProps {
  expanded: boolean;
  destinations: Destination[];
}

export function QuickNavigation({ expanded, destinations }: QuickNavigationProps) {
  const { t } = useTranslation();
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const shortcut = /mac/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  const label = t('nav.quickJump');
  const term = query.trim().toLowerCase();
  const results = destinations.filter(item =>
    [item.label, item.keywords].some(value => value?.toLowerCase().includes(term)),
  );
  const active = Math.min(index, results.length - 1);

  function show() {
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
  }, [active, listId, term]);

  function choose(destination: Destination) {
    dialog.current?.close();
    destination.open();
  }

  return <>
    <button className="nav-item quick-jump-trigger" title={label + ' · ' + shortcut}
      aria-label={label} aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" onClick={show}>
      <Search size={16} />
      {expanded && <><span className="nav-item-text">{label}</span><kbd>{shortcut}</kbd></>}
    </button>
    {createPortal(
      <dialog className="quick-jump" ref={dialog} aria-label={label}
        onClose={() => { setQuery(''); setIndex(0); }}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="quick-jump-input">
          <Search size={18} />
          <input ref={input} value={query} placeholder={t('nav.findPage')} autoComplete="off"
            role="combobox" aria-label={t('nav.findPage')} aria-controls={listId}
            aria-expanded="true" aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
            onChange={event => { setQuery(event.target.value); setIndex(0); }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || !results.length) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                choose(results[active]);
              } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setIndex((active + step + results.length) % results.length);
              }
            }} />
          <button type="button" aria-label={t('common.close')} onClick={() => dialog.current?.close()}>Esc</button>
        </div>
        <div className="quick-jump-list" id={listId} role="listbox" aria-label={label}>
          {results.map((item, i) => (
            <div key={item.id} role="option" id={listId + '-' + i} aria-selected={i === active}
              onMouseMove={() => setIndex(i)} onClick={() => choose(item)}>
              {item.icon}<span>{item.label}</span>{i === active && <CornerDownLeft size={15} />}
            </div>
          ))}
        </div>
        {!results.length && <p role="status">{t('apiKeyFun.relayUI.noMatch')}</p>}
      </dialog>, document.body,
    )}
  </>;
}
