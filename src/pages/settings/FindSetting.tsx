import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, ChevronDown, Search, X } from 'lucide-react';

// Search only visible setting labels, never credentials, inputs or hidden tabs.
export function FindSetting() {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);

  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f'
        && !document.querySelector('dialog[open],.modal-overlay')) {
        e.preventDefault();
        input.current?.select();
      }
    }
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);

  useEffect(() => {
    const root = input.current?.closest('.preferences-desk')?.querySelector('.settings-content');
    const text = query.trim().toLowerCase();
    if (!text || !root) { setCount(0); return; }
    const matches = Array.from(root.querySelectorAll<HTMLElement>('.settings-row, .group-title'))
      .filter(row => row.getClientRects().length && (row.matches('.group-title') ? row :
        row.querySelector('.row-label'))?.textContent?.toLowerCase().includes(text));
    setCount(matches.length);
    if (!matches.length) return;
    const hit = matches[index % matches.length];
    hit.classList.add('setting-match');
    hit.scrollIntoView({ block:'center', inline:'nearest' });
    return () => hit.classList.remove('setting-match');
  }, [index, query]);

  const move = (step: number) => { if (count) setIndex(i => (i + step + count) % count); };
  const clear = () => { setQuery(''); setIndex(0); input.current?.focus(); };
  return <div className="find-setting">
    <div className="preference-search-field"><Search size={15}/>
      <input ref={input} value={query} aria-label={t('releaseHub.find')} placeholder={t('releaseHub.find')}
        onChange={e => { setIndex(0); setQuery(e.target.value); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') clear();
          if (e.key === 'Enter') { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
        }} />
      {query && <button type="button" aria-label={t('common.clear', 'Clear')} onClick={clear}><X size={14}/></button>}
    </div>
    {query.trim() && <div role="status">
      <span>{count ? (index % count + 1) + ' / ' + count : t('releaseHub.noMatches')}</span>
      {count > 1 && <>
        <button type="button" aria-label={t('releaseHub.first')} onClick={() => move(-1)}><ChevronUp size={15}/></button>
        <button type="button" aria-label={t('releaseHub.next')} onClick={() => move(1)}><ChevronDown size={15}/></button>
      </>}
    </div>}
  </div>;
}
