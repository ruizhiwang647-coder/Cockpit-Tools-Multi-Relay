import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { settingSearchHints, visibleSettingMatches, type SettingsTab } from './settingSearch';

interface FindSettingProps {
  activeTab: SettingsTab;
  tabs: readonly { value: SettingsTab; label: string }[];
  onChangeTab: (tab: SettingsTab) => void;
}

export function FindSetting({ activeTab, tabs, onChangeTab }: FindSettingProps) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState({ tab: activeTab, index: 0 });
  const index = cursor.tab === activeTab ? cursor.index : 0;
  const [count, setCount] = useState(0);
  const text = query.trim().toLowerCase();
  const hints = useMemo(() => settingSearchHints(t, zh), [t, zh]);
  const suggestions = text ? tabs.filter(tab => tab.value !== activeTab &&
    [tab.label, ...hints[tab.value]].some(label => label.toLowerCase().includes(text))) : [];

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
    if (!text || !root) { setCount(0); return; }
    let hit: HTMLElement | undefined;
    const refresh = () => {
      const matches = visibleSettingMatches(root, text);
      setCount(matches.length);
      const next = matches.length ? matches[index % matches.length] : undefined;
      if (hit === next) return;
      hit?.classList.remove('setting-match');
      hit = next;
      hit?.classList.add('setting-match');
      hit?.scrollIntoView({ block: 'center', inline: 'nearest' });
    };
    refresh();
    // Some labels appear after loading a panel or enabling a dependent option.
    const observer = new MutationObserver(refresh);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      hit?.classList.remove('setting-match');
    };
  }, [activeTab, index, text, t]);

  const move = (step: number) => {
    if (count) setCursor({ tab: activeTab, index: (index + step + count) % count });
  };
  const changeQuery = (value: string) => { setQuery(value); setCursor({ tab: activeTab, index: 0 }); };
  const clear = () => { changeQuery(''); input.current?.focus(); };
  const jump = (tab: SettingsTab) => {
    setCursor({ tab, index: 0 });
    onChangeTab(tab);
    input.current?.focus({ preventScroll: true });
  };
  return <div className="find-setting">
    <div className="preference-search-field"><Search size={15}/>
      <input ref={input} value={query} aria-label={t('releaseHub.find')} placeholder={t('releaseHub.find')}
        onChange={e => changeQuery(e.target.value)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') clear();
          if (e.key === 'Enter') {
            e.preventDefault();
            if (!count && suggestions.length === 1) jump(suggestions[0].value);
            else move(e.shiftKey ? -1 : 1);
          }
        }} />
      {query && <button type="button" aria-label={t('common.clear', 'Clear')} onClick={clear}><X size={14}/></button>}
    </div>
    {text && <div role="status">
      <span>{count ? (index % count + 1) + ' / ' + count :
        (zh ? '当前分组无匹配' : 'No matches in this group')}</span>
      {count > 1 && <>
        <button type="button" aria-label={t('releaseHub.first')} onClick={() => move(-1)}><ChevronUp size={15}/></button>
        <button type="button" aria-label={t('releaseHub.next')} onClick={() => move(1)}><ChevronDown size={15}/></button>
      </>}
      {suggestions.length > 0 && <div className="setting-search-groups">
        <span>{zh ? '在其他分组查找' : 'Search other groups'}</span>
        {suggestions.map(tab => <button type="button" key={tab.value} onClick={() => jump(tab.value)}>
          {tab.label}<ChevronRight size={14} />
        </button>)}
      </div>}
    </div>}
  </div>;
}
