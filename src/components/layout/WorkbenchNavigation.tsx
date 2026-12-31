import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  Check, ChevronDown, CircleHelp, Clock3, LayoutDashboard, Layers, MessagesSquare, Moon, Network,
  Pin, Settings, SlidersHorizontal, Sun, Users, Wrench, Search, ChevronRight,
} from 'lucide-react';
import { appName } from '../../branding';
import { isAccountPlatform, type PlatformId } from '../../types/platform';
import type { Page } from '../../types/navigation';
import { getPlatformLabel, renderPlatformIcon } from '../../utils/platformMeta';
import { bindingSummary } from '../../utils/bindingSummary';
import { useCodexAccountStore } from '../../stores/useCodexAccountStore';
import { useCodexInstanceStore } from '../../stores/useCodexInstanceStore';
import { defaultGeneralSaveCoordinator } from '../../pages/settings/generalSaveCoordinator';
import { containsWithScrollbar } from '../../utils/scrollbarContainment';
import type { Destination } from './QuickNavigation';
import type { CodexDestination } from './relayNavigation';
import { matchNavigation } from './navigationSearch';
import './WorkbenchNavigation.css';

type PlatformItem = Destination & { platform: PlatformId; pinned: boolean; hidden: boolean };

interface WorkbenchNavigationProps {
  page: Page;
  setPage: (page: Page) => void;
  currentPlatform: PlatformId | null;
  platforms: PlatformItem[];
  codexTools: Destination[];
  sharedTools: Destination[];
  onOpenRelay?: () => void;
  openCodex: (tab: CodexDestination) => void;
  onOpenPlatformLayout: () => void;
  onLogoClick: () => void;
  quickNavigation: ReactNode;
  updates: ReactNode;
}

interface MenuProps {
  name: string;
  label: string;
  trigger: ReactNode;
  items: (Destination & { selected?: boolean; pinned?: boolean; section?: string })[];
  active?: boolean;
  description?: string;
  manage?: Destination;
}

// A disclosure with native buttons keeps Tab, Shift+Tab and activation semantics.
function WorkbenchMenu({ name, label, trigger, items, active, description, manage }: MenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const [filter, setFilter] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const matches = matchNavigation(items, filter);
  const prompt = name === 'platforms' ? (zh ? '搜索平台' : 'Search platforms') : (zh ? '搜索工具' : 'Search tools');
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) {
      setFilter('');
      return;
    }
    const root = panel.current;
    const first = root?.querySelector<HTMLButtonElement>('button[aria-current]') ?? root?.querySelector('button');
    if (name === 'platforms') search.current?.focus({ preventScroll: true });
    else first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'nearest' });
    const dismiss = (event: Event) => {
      if (!containsWithScrollbar(wrapper.current, event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open, name]);

  function close() {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  }

  function choose(item: Destination) {
    close();
    item.open();
  }

  return <div ref={wrapper} className={'workbench-menu workbench-' + name} onKeyDown={event => {
    if (event.nativeEvent.isComposing) return;
    if (!open && event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
    } else if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (open && event.target === search.current && event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat && matches.length) choose(matches[0]);
    } else if (open && event.target === search.current && ['Home', 'End'].includes(event.key) && filter) {
      return;
    } else if (open && event.target !== search.current && event.key.length === 1
      && !event.ctrlKey && !event.altKey && !event.metaKey && event.key !== ' ') {
      event.preventDefault();
      search.current?.focus();
      setFilter(value => value + event.key);
    } else if (open && panel.current && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const options = Array.from(panel.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const index = options.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : index < 0 ? event.key === 'ArrowDown' ? 0 : options.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      options[next]?.focus();
    }
  }}>
    <button type="button" ref={button} className="workbench-trigger" title={label}
      aria-label={label} aria-expanded={open} aria-controls={open ? menuId : undefined}
      aria-current={active ? 'page' : undefined} onClick={() => setOpen(value => !value)}>
      {trigger}
    </button>
    {open && <div id={menuId} ref={panel} className="workbench-popover" role="group" aria-label={label}>
      <label className="workbench-filter">
        <Search size={15} />
        <input ref={search} type="search" aria-label={prompt} placeholder={prompt} autoComplete="off"
          value={filter} onChange={event => {
            setFilter(event.target.value);
            panel.current?.querySelector('.workbench-choices')?.scrollTo(0, 0);
          }} />
        <small aria-live="polite">{matches.length}</small>
      </label>
      {description && !filter && <p>{description}</p>}
      <div className="workbench-choices">
        {!matches.length && <p role="status">{zh ? '没有匹配项，试试其他关键词' : 'No match. Try a different keyword.'}</p>}
        {matches.map((item, i) => <Fragment key={item.id}>
          {item.section && matches[i - 1]?.section !== item.section &&
            <div className="workbench-section">{item.section}</div>}
          <button type="button" aria-current={item.selected ? 'page' : undefined} onClick={() => choose(item)}>
            {item.icon}<span>{item.label}</span>{item.note && <small>{item.note}</small>}
            {item.selected ? <Check /> : item.pinned && <Pin />}
          </button>
        </Fragment>)}
      </div>
      {manage && <button type="button" className="workbench-manage" onClick={() => choose(manage)}>
        {manage.icon}<span>{manage.label}</span>
      </button>}
    </div>}
  </div>;
}

function ThemeSwitch() {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  useEffect(() => {
    const sync = () => setDark(document.documentElement.dataset.theme === 'dark');
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    sync();
    return () => observer.disconnect();
  }, []);

  async function toggle() {
    if (pending) return;
    const theme = dark ? 'light' : 'dark';
    setFailed(false);
    // Settings owns its draft while mounted. Otherwise queue behind outstanding autosaves.
    if (!window.dispatchEvent(new CustomEvent('workbench:theme', { detail: theme, cancelable: true }))) return;
    setPending(true);
    await defaultGeneralSaveCoordinator.enqueue(async () => {
      try {
        await invoke('patch_general_config', { updates: { theme } });
        const saved = defaultGeneralSaveCoordinator.getPersistedPayload();
        if (saved) defaultGeneralSaveCoordinator.setPersistedPayload({ ...saved, theme });
        document.documentElement.dataset.theme = theme;
      } catch {
        setFailed(true);
      }
      window.dispatchEvent(new Event('config-updated'));
    });
    setPending(false);
  }

  const label = t(dark ? 'settings.general.themeLight' : 'settings.general.themeDark');
  return <>
    <button type="button" title={label} aria-label={label} disabled={pending} onClick={toggle}>
      {dark ? <Sun /> : <Moon />}
    </button>
    {failed && <small role="alert">{t('common.failed')}</small>}
  </>;
}

function CodexInstanceLink({ open, showBinding }: { open: () => void; showBinding: boolean }) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const profile = useCodexInstanceStore(s => s.instances.find(instance => instance.isDefault));
  const error = useCodexInstanceStore(s => s.error);
  const account = useCodexAccountStore(s => s.currentAccount);
  const verified = showBinding && !error && profile && bindingSummary([profile], account).state === 'verified';
  const hint = zh ? '中转站只操作默认实例。其他实例请在「应用多开」中管理。'
    : 'Relay changes target the default instance only. Manage other instances in Instances.';
  return <button type="button" className="workbench-instance" title={hint} aria-description={hint} onClick={open}>
    <Layers size={16} /><span>{t('instances.defaultName')}</span>
    {verified && <small>{zh ? '已绑定' : 'Bound'} · {account?.auth_mode === 'apikey' ? 'API' : 'ChatGPT'}</small>}
  </button>;
}

export function WorkbenchNavigation({
  page, setPage, currentPlatform, platforms, sharedTools, codexTools, openCodex,
  onOpenRelay, onOpenPlatformLayout, onLogoClick, quickNavigation, updates,
}: WorkbenchNavigationProps) {
  const { t, i18n } = useTranslation();
  const zh = i18n.language.startsWith('zh');
  const [codexTab, setCodexTab] = useState('overview');
  const [previousPlatform, setPreviousPlatform] = useState<PlatformId>('codex');
  useLayoutEffect(() => {
    const update = (event: Event) => setCodexTab((event as CustomEvent<string>).detail);
    window.addEventListener('cockpit:codex-tab', update);
    return () => window.removeEventListener('cockpit:codex-tab', update);
  }, []);
  const context = page === 'api-relay' || page === 'dashboard' ? 'codex' : currentPlatform;
  useEffect(() => {
    if (context) setPreviousPlatform(context);
  }, [context]);
  const current = platforms.find(item => item.platform === (context ?? previousPlatform))
    ?? platforms.find(item => item.platform === 'codex') ?? platforms[0];
  const platform = current?.platform;
  const codex = platform === 'codex';
  const antigravity = platform === 'antigravity';
  const platformLabel = platform ? getPlatformLabel(platform, t) : t('nav.morePlatforms');
  const platformItems = platforms.map(item => ({
    ...item,
    note: item.hidden ? t('platformLayout.hiddenBadge') : undefined,
    selected: item.id === current?.id,
    section: item.pinned ? (zh ? '常用平台' : 'Pinned') : (zh ? '更多平台' : 'More platforms'),
  }));
  const contextTools = [
    ...(codex ? codexTools.map(item => ({ ...item, selected: page === 'codex' && codexTab === item.id }))
      : antigravity ? [
        { id: 'instances', icon: <Layers />, label: t('nav.instances'), selected: page === 'instances', open: () => setPage('instances') },
        { id: 'wakeup', icon: <Clock3 />, label: t('nav.wakeup'), selected: page === 'wakeup', open: () => setPage('wakeup') },
      ] : []),
  ];
  const tools = [
    ...contextTools.map(item => ({ ...item, section: platformLabel })),
    ...sharedTools.map(item => ({ ...item, section: zh ? '通用工具' : 'General tools', selected: page === (item.id === 'proxy' ? 'proxy-management' : item.id) })),
  ];
  const tasks = [
    { id: 'dashboard', label: zh ? '概览' : 'Home', icon: <LayoutDashboard />, current: page === 'dashboard', open: () => setPage('dashboard') },
    ...(onOpenRelay ? [{ id: 'relay', label: t('nav.apiRelay'), icon: <Network />, current: page === 'api-relay',
      title: codex ? t('nav.apiRelay') : 'Codex · ' + t('nav.apiRelay'), open: onOpenRelay }] : []),
    ...(current ? [{
      id: 'accounts', label: isAccountPlatform(current.platform) ? (zh ? '账号' : 'Accounts') : (zh ? '平台' : 'Platform'),
      icon: <Users />, current: currentPlatform === platform && (codex ? codexTab === 'overview'
        : !tools.some(item => item.selected)), open: codex ? () => openCodex('overview') : current.open,
    }] : []),
    ...(codex ? [{ id: 'sessions', label: zh ? '会话' : 'Sessions', icon: <MessagesSquare />,
      current: page === 'codex' && codexTab === 'sessions', open: () => openCodex('sessions') }] : []),
  ];
  const toolsLabel = zh ? '工具' : 'Tools';
  const manage = { id: 'layout', label: t('platformLayout.openFromMore'), icon: <SlidersHorizontal />, open: onOpenPlatformLayout };

  return <>
    <div className="workbench-rail">
      <button type="button" className="workbench-logo" title={appName} onClick={onLogoClick}>
        <img src="/app-brand.png" width="40" height="40" alt={appName} />
      </button>
      {tasks.map(item => <button type="button" key={item.id} title={('title' in item && item.title) || item.label}
        aria-current={item.current ? 'page' : undefined} onClick={item.open}>
        {item.icon}<span>{item.label}</span>
      </button>)}
      <WorkbenchMenu name="tools" label={toolsLabel} items={tools}
        active={tools.some(item => item.selected) || (page === 'codex' && !['overview', 'sessions'].includes(codexTab))}
        trigger={<><Wrench /><span>{toolsLabel}</span><ChevronRight className="menu-cue" aria-hidden /></>} />
      <div className="workbench-space" />
      <button type="button" aria-current={page === 'manual' ? 'page' : undefined}
        title={t('nav.manual')} onClick={() => setPage('manual')}>
        <CircleHelp /><span>{zh ? '帮助' : 'Help'}</span>
      </button>
      <button type="button" aria-current={page === 'settings' ? 'page' : undefined}
        title={t('nav.settings')} onClick={() => setPage('settings')}>
        <Settings /><span>{t('nav.settings')}</span>
      </button>
    </div>
    <div className="flight-bar">
      <button type="button" className="flight-brand" title={appName} onClick={() => setPage('dashboard')}>
        <strong>Cockpit Tools</strong><small>Multi-Relay</small>
      </button>
      <WorkbenchMenu name="platforms" label={t('nav.morePlatforms') + ' · ' + platformLabel}
        trigger={<>{platform && renderPlatformIcon(platform, 17)}<span>{platformLabel}</span><ChevronDown className="menu-cue" size={14} /></>}
        items={platformItems} manage={manage}
        description={!codex ? (zh ? '会话快捷入口仅适用于 Codex。其他功能请在各平台内查看。'
          : 'The Sessions shortcut is available for Codex. Check each platform for its own tools.') : undefined} />
      {codex && <CodexInstanceLink open={() => openCodex('instances')} showBinding={page === 'codex'} />}
      {quickNavigation}
      <div className="workbench-actions">
        <ThemeSwitch />
        {updates}
      </div>
    </div>
  </>;
}
