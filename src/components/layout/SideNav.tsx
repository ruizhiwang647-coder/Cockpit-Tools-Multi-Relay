import { openProxyManagement } from '../../utils/proxyManagementNavigation';
import { PanelBottom, Settings, GaugeCircle, LayoutGrid, SlidersHorizontal, FileText, ChevronDown, PanelLeftClose, PanelLeftOpen, ShieldCheck, Globe2, Network, MessagesSquare, Clock3, Layers, Server, BookOpen, Users } from 'lucide-react';
import { QuickNavigation } from './QuickNavigation';
import { WorkbenchNavigation } from './WorkbenchNavigation';
import { selectCodexDestination, type CodexDestination } from './relayNavigation';
import { selectLayout, useWorkspaceLayout } from './workspaceLayout';
import { useCockpitMotion } from './useCockpitMotion';
import { appName, appUpdatesEnabled } from '../../branding';
import { ReleaseButton } from '../MultiRelayUpdates';
import { useTranslation } from 'react-i18next';
import { containsWithScrollbar } from '../../utils/scrollbarContainment';
import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Page } from '../../types/navigation';
import { isMenuVisiblePlatform, PlatformId, PLATFORM_PAGE_MAP } from '../../types/platform';
import {
  API_RELAY_LAYOUT_ENTRY_ID,
  ApiRelayLayoutEntryId,
  makePlatformEntryId,
  resolveGroupChildIcon,
  resolveGroupChildName,
  parseGroupEntryId,
  parsePlatformEntryId,
  PlatformLayoutEntryId,
  PlatformLayoutGroup,
  resolveEntryDefaultPlatformId,
  resolveEntryIdForPlatform,
  usePlatformLayoutStore,
} from '../../stores/usePlatformLayoutStore';
import { useSideNavLayoutStore } from '../../stores/useSideNavLayoutStore';
import { useGlobalModal } from '../../hooks/useGlobalModal';
import { getPlatformLabel, renderPlatformIcon } from '../../utils/platformMeta';
import { partitionSideNavEntries, resolveClassicPlatformSections } from '../../utils/sideNavPlatformEntries';
import { useRemoteConfigStore } from '../../stores/useRemoteConfigStore';

interface SideNavProps {
  classicCollapsed: boolean;
  onToggleClassicCollapsed: () => void;
  page: Page;
  setPage: (page: Page) => void;
  onOpenPlatformLayout: () => void;
  easterEggClickCount: number;
  onEasterEggTriggerClick: () => void;
  hasBreakoutSession: boolean;
  updateActionState: 'hidden' | 'available' | 'downloading' | 'installing' | 'ready';
  updateProgress: number;
  onUpdateActionClick: () => void;
  updateRemindersEnabled: boolean;
  onOpenLogViewer: () => void;
}

interface FlyingRocket {
  id: number;
  x: number;
}

type SideNavEntryId = PlatformLayoutEntryId | ApiRelayLayoutEntryId;

interface SideNavEntry {
  id: SideNavEntryId;
  kind: 'platform' | 'api-relay';
  label: string;
  hidden: boolean;
  targetPlatformId: PlatformId | null;
  platformIds: PlatformId[];
  group: PlatformLayoutGroup | null;
  childIcon?: ReturnType<typeof resolveGroupChildIcon>;
}

const PAGE_PLATFORM_MAP: Partial<Record<Page, PlatformId>> = {
  overview: 'antigravity',
  'gemini-desktop': 'gemini_desktop',
  codex: 'codex',
  'codex-api-service': 'codex_api_service',
  claude: 'claude_manager',
  'claude-cli': 'claude_manager',
  zed: 'zed',
  'github-copilot': 'github-copilot',
  windsurf: 'windsurf',
  kiro: 'kiro',
  cursor: 'cursor',
  grok: 'grok',
  codebuddy: 'codebuddy',
  'codebuddy-cn': 'codebuddy_cn',
  qoder: 'qoder',
  'qoder-cn': 'qoder_cn',
  zcode: 'zcode',
  t3code: 't3code',
  orca: 'orca',
  trae: 'trae',
  'trae-solo': 'trae_solo',
  'trae-cn': 'trae_cn',
  'trae-solo-cn': 'trae_solo_cn',
  workbuddy: 'workbuddy',
  workbuddy_ai: 'workbuddy_ai',
  minimaxcode: 'minimaxcode',
};

const APP_DISPLAY_NAME =
  import.meta.env.VITE_COCKPIT_TOOLS_PROFILE === 'dev' ? `${appName} Dev` : appName;

const CLASSIC_NAV_MIN_SCALE = 0.85;
const CLASSIC_NAV_SCALE_EPSILON = 0.004;
const CLASSIC_NAV_SCROLL_EPSILON = 4;

function renderEntryIcon(entry: SideNavEntry, size: number) {
  if (entry.kind === 'api-relay') {
    return <Network className="nav-item-icon" size={size} aria-hidden="true" />;
  }

  if (entry.childIcon) {
    const { iconKind, iconCustomDataUrl, iconPlatformId } = entry.childIcon;
    return iconKind === 'custom' && iconCustomDataUrl ? (
      <img
        src={iconCustomDataUrl}
        alt=""
        className="side-nav-group-icon"
        width={size}
        height={size}
      />
    ) : renderPlatformIcon(iconPlatformId, size);
  }

  if (entry.group && entry.group.iconKind === 'custom' && entry.group.iconCustomDataUrl) {
    return (
      <img
        src={entry.group.iconCustomDataUrl}
        alt={entry.label}
        className="side-nav-group-icon"
        style={{ width: size, height: size }}
      />
    );
  }

  if (entry.group) {
    const iconPlatform = entry.group.iconPlatformId ?? entry.targetPlatformId;
    return iconPlatform ? renderPlatformIcon(iconPlatform, size) : null;
  }

  return entry.targetPlatformId ? renderPlatformIcon(entry.targetPlatformId, size) : null;
}

function isAntigravitySuitePage(page: Page): boolean {
  return (
    page === 'overview' ||
    page === 'antigravity-usage' ||
    page === 'instances' ||
    page === 'wakeup' ||
    page === 'verification'
  );
}

export function SideNav({
  classicCollapsed,
  onToggleClassicCollapsed,
  page,
  setPage,
  onOpenPlatformLayout,
  easterEggClickCount,
  onEasterEggTriggerClick,
  hasBreakoutSession,
  updateActionState,
  updateProgress,
  onUpdateActionClick,
  updateRemindersEnabled,
  onOpenLogViewer,
}: SideNavProps) {
  const { t } = useTranslation();
  const { showModal } = useGlobalModal();
  const [flyingRockets, setFlyingRockets] = useState<FlyingRocket[]>([]);
  const [showMore, setShowMore] = useState(false);
  const [classicAdaptiveScale, setClassicAdaptiveScale] = useState(1);
  const [classicNavNeedsScroll, setClassicNavNeedsScroll] = useState(false);
  const [classicHandleTop, setClassicHandleTop] = useState<number | null>(null);
  const [morePopoverPosition, setMorePopoverPosition] = useState({
    top: 120,
    left: 210,
    maxHeight: 560,
  });
  const sideNavLayoutMode = useSideNavLayoutStore((state) => state.mode);
  const classicPlatformSections = useSideNavLayoutStore((state) => state.classicPlatformSections);
  const setSideNavLayoutMode = useSideNavLayoutStore((state) => state.setMode);
  const hideClassicSwitchPrompt = useSideNavLayoutStore((state) => state.hideClassicSwitchPrompt);
  const setHideClassicSwitchPrompt = useSideNavLayoutStore((state) => state.setHideClassicSwitchPrompt);
  const isClassicLayout = sideNavLayoutMode === 'classic';
  const { layout, compact } = useWorkspaceLayout(sideNavLayoutMode);
  const dock = layout === 'dock';
  const classic = layout === 'classic';
  const switchDock = () => {
    setShowMore(false);
    selectLayout(dock ? 'classic' : 'dock', setSideNavLayoutMode);
  };
  const isClassicCollapsed = isClassicLayout && classicCollapsed;
  const showClassicLabels = isClassicLayout && !classicCollapsed;
  const rocketIdRef = useRef(0);
  const classicSwitchDontAskAgainRef = useRef(false);
  const sideNavRef = useRef<HTMLElement>(null);
  useCockpitMotion(sideNavRef, page);
  const updateEntryRef = useRef<HTMLDivElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const navItemsRef = useRef<HTMLDivElement>(null);
  const bottomActionsRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const morePopoverRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  const {
    orderedEntryIds,
    disabledPlatformIds,
    hiddenEntryIds,
    sidebarEntryIds,
    platformGroups,
    apiRelaySidebarVisible,
    apiRelayEntryOrder,
  } = usePlatformLayoutStore();
  const remoteHiddenPlatformIds = useRemoteConfigStore((state) => state.hiddenPlatformIds);

  const currentPlatformId = isAntigravitySuitePage(page)
    ? 'antigravity'
    : PAGE_PLATFORM_MAP[page] ?? null;
  const hiddenSet = useMemo(() => new Set(hiddenEntryIds), [hiddenEntryIds]);
  const sidebarSet = useMemo(() => new Set(sidebarEntryIds), [sidebarEntryIds]);
  const remoteHiddenPlatformSet = useMemo(
    () => new Set(remoteHiddenPlatformIds),
    [remoteHiddenPlatformIds],
  );
  const isPlatformAvailable = useCallback(
    (platformId: PlatformId) =>
      isMenuVisiblePlatform(platformId) && !remoteHiddenPlatformSet.has(platformId) && !disabledPlatformIds.includes(platformId),
    [remoteHiddenPlatformSet, disabledPlatformIds],
  );
  const apiRelayEntryVisible = apiRelaySidebarVisible;

  const orderedEntries = useMemo<SideNavEntry[]>(() => {
    const platformEntries: SideNavEntry[] = orderedEntryIds
      .map<SideNavEntry | null>((entryId) => {
        const platformId = parsePlatformEntryId(entryId);
        if (platformId) {
          if (!isPlatformAvailable(platformId)) {
            return null;
          }
          return {
            id: entryId,
            kind: 'platform' as const,
            label: getPlatformLabel(platformId, t),
            hidden: hiddenSet.has(entryId),
            targetPlatformId: platformId,
            platformIds: [platformId],
            group: null,
          };
        }

        const groupId = parseGroupEntryId(entryId);
        if (!groupId) {
          return null;
        }
        const group = platformGroups.find((item) => item.id === groupId);
        if (!group) {
          return null;
        }

        const visiblePlatformIds = group.platformIds.filter(isPlatformAvailable);
        if (visiblePlatformIds.length === 0) {
          return null;
        }

        const resolvedTargetPlatformId = resolveEntryDefaultPlatformId(entryId, platformGroups);
        const targetPlatformId = resolvedTargetPlatformId && visiblePlatformIds.includes(resolvedTargetPlatformId)
          ? resolvedTargetPlatformId
          : visiblePlatformIds[0];
        if (!targetPlatformId) {
          return null;
        }

        return {
          id: entryId,
          kind: 'platform' as const,
          label: group.name,
          hidden: hiddenSet.has(entryId),
          targetPlatformId,
          platformIds: visiblePlatformIds,
          group,
        };
      })
      .filter((entry): entry is SideNavEntry => !!entry);

    if (!apiRelayEntryVisible) {
      return platformEntries;
    }

    const result = [...platformEntries];
    const insertIndex = Math.max(0, Math.min(apiRelayEntryOrder, result.length));
    result.splice(insertIndex, 0, {
      id: API_RELAY_LAYOUT_ENTRY_ID,
      kind: 'api-relay',
      label: t('nav.apiRelay', '中转站'),
      hidden: false,
      targetPlatformId: null,
      platformIds: [],
      group: null,
    });
    return result;
  }, [
    apiRelayEntryOrder,
    apiRelayEntryVisible,
    orderedEntryIds,
    platformGroups,
    hiddenSet,
    isPlatformAvailable,
    t,
  ]);

  const orderedEntriesWithChildren = useMemo(() => orderedEntries.flatMap((entry) => {
    const items = [entry];
    const group = entry.group;
    if (!group) return items;

    for (const platformId of entry.platformIds) {
      const id = makePlatformEntryId(platformId);
      if (!isClassicLayout && !sidebarSet.has(id)) continue;
      items.push({
        id,
        kind: 'platform',
        label: resolveGroupChildName(group, platformId, getPlatformLabel(platformId, t)),
        hidden: entry.hidden,
        targetPlatformId: platformId,
        platformIds: [platformId],
        group: null,
        childIcon: resolveGroupChildIcon(group, platformId),
      });
    }
    return items;
  }), [orderedEntries, isClassicLayout, sidebarSet, t]);

  const { sidebar: sidebarMenuEntries, more: classicMoreEntries } = useMemo(() => {
    const legacy = partitionSideNavEntries(orderedEntriesWithChildren, sidebarSet, sideNavLayoutMode);
    if (!isClassicLayout) return legacy;

    const platformEntries = orderedEntriesWithChildren.filter((entry) => entry.kind === 'platform');
    const byId = new Map<string, SideNavEntry>(platformEntries.map((entry) => [entry.id, entry]));
    const sections = resolveClassicPlatformSections([...byId.keys()], sidebarSet, classicPlatformSections);
    const resolve = (ids: string[]) => ids.flatMap((id) => {
      const entry = byId.get(id);
      return entry ? [entry] : [];
    });
    const sidebar = resolve(sections.sidebar);
    const relayIndex = legacy.sidebar.findIndex((entry) => entry.kind === 'api-relay');
    if (relayIndex >= 0) sidebar.splice(relayIndex, 0, legacy.sidebar[relayIndex]);
    return { sidebar, more: resolve(sections.more) };
  }, [orderedEntriesWithChildren, sidebarSet, sideNavLayoutMode, isClassicLayout, classicPlatformSections]);

  const navigateToPlatform = useCallback((platformId: PlatformId) => {
    setPage(PLATFORM_PAGE_MAP[platformId]);
  }, [setPage]);

  const navigateToEntry = useCallback((entry: SideNavEntry) => {
    if (entry.kind === 'api-relay') {
      setPage('api-relay');
      return;
    }
    if (entry.targetPlatformId) {
      navigateToPlatform(entry.targetPlatformId);
    }
  }, [navigateToPlatform, setPage]);

  const classicScaleContentKey = useMemo(
    () => sidebarMenuEntries
      .map((entry) => `${entry.id}:${entry.platformIds.join(',')}`)
      .join('|'),
    [sidebarMenuEntries],
  );

  const sidebarMenuEntryIdSet = useMemo(
    () => new Set(sidebarMenuEntries.map((entry) => entry.id)),
    [sidebarMenuEntries],
  );
  let currentEntryId: SideNavEntryId | null = null;
  if (page === 'api-relay') {
    currentEntryId = API_RELAY_LAYOUT_ENTRY_ID;
  } else if (currentPlatformId) {
    const individualEntryId = makePlatformEntryId(currentPlatformId);
    const groupEntryId = resolveEntryIdForPlatform(currentPlatformId, platformGroups);
    const usesVisibleGroup = sidebarMenuEntries.some((entry) => entry.id === groupEntryId
      && entry.targetPlatformId === currentPlatformId);
    const useIndividualEntry = sidebarMenuEntryIdSet.has(individualEntryId)
      || (isClassicLayout && !usesVisibleGroup && classicMoreEntries.some((entry) => entry.id === individualEntryId));
    currentEntryId = useIndividualEntry
      ? individualEntryId
      : groupEntryId;
  }

  const sidebarMenuPlatformIdSet = useMemo(
    () => new Set(
      sidebarMenuEntries
        .map((entry) => entry.targetPlatformId)
        .filter((platformId): platformId is PlatformId => !!platformId),
    ),
    [sidebarMenuEntries],
  );

  const moreMenuEntries = useMemo<SideNavEntry[]>(
    () => {
      if (isClassicLayout) {
        return classicMoreEntries;
      }

      return orderedEntries
        .map((entry) => {
          if (entry.kind === 'api-relay') {
            return sidebarMenuEntryIdSet.has(entry.id) ? null : entry;
          }
          const remainingPlatformIds = entry.platformIds.filter(
            (platformId) => !sidebarMenuPlatformIdSet.has(platformId),
          );
          if (remainingPlatformIds.length === 0) {
            return null;
          }
          const resolvedTargetPlatformId = entry.targetPlatformId && remainingPlatformIds.includes(entry.targetPlatformId)
            ? entry.targetPlatformId
            : remainingPlatformIds[0];
          return {
            ...entry,
            targetPlatformId: resolvedTargetPlatformId,
            platformIds: remainingPlatformIds,
          };
        })
        .filter((entry): entry is SideNavEntry => !!entry);
    },
    [isClassicLayout, classicMoreEntries, orderedEntries, sidebarMenuEntryIdSet, sidebarMenuPlatformIdSet],
  );

  // A group's default destination can also appear under More Platforms.
  const navigationEntries = [...sidebarMenuEntries, ...moreMenuEntries].filter((entry, index, entries) =>
    index === entries.findIndex(other => other.targetPlatformId === entry.targetPlatformId && other.label === entry.label),
  );
  const openCodex = (tab: CodexDestination) => {
    selectCodexDestination(tab);
    setPage('codex');
  };
  const platforms = navigationEntries.flatMap(entry => entry.targetPlatformId ? [{
    id: entry.id,
    platform: entry.targetPlatformId,
    group: 'platforms' as const,
    pinned: sidebarMenuEntryIdSet.has(entry.id),
    hidden: entry.hidden,
    label: entry.label,
    icon: renderEntryIcon(entry, 17),
    keywords: entry.targetPlatformId + ' ' + getPlatformLabel(entry.targetPlatformId, t),
    open: () => navigateToEntry(entry),
  }] : []);
  const codexAvailable = isPlatformAvailable('codex');
  const codexTools = codexAvailable ? [
    { id: 'instances', keywords: '应用多开 多开实例 默认实例 重启 instances', label: t('instances.title'), icon: <Layers />, open: () => openCodex('instances') },
    { id: 'providers', keywords: '模型供应商 模型列表 目录 模型管理 API keys provider model', label: t('codex.modelProviders.tab'), icon: <Server />, open: () => openCodex('providers') },
    { id: 'wakeup', keywords: '唤醒任务 定时 wakeup', label: t('codex.wakeup.tab'), icon: <Clock3 />, open: () => openCodex('wakeup') },
  ] : [];
  const sharedTools = [
    { id: 'proxy', keywords: '代理管理 网络代理 节点 proxy', label: t('codex.proxy.management'), icon: <Globe2 />, open: () => openProxyManagement() },
    { id: '2fa', keywords: '双重验证 两步验证 验证码 身份验证器 OTP 2FA MFA', label: t('nav.2faManager'), icon: <ShieldCheck />, open: () => setPage('2fa') },
    { id: 'logs', keywords: '应用日志 运行日志 错误记录 日志查看器 logs', label: t('nav.logs'), icon: <FileText />, open: onOpenLogViewer },
    { id: 'layout', keywords: '平台布局 显示平台 隐藏平台 钉选 layout', label: t('platformLayout.title'), icon: <SlidersHorizontal />, open: onOpenPlatformLayout },
  ];
  const onOpenRelay = apiRelayEntryVisible ? () => setPage('api-relay') : undefined;
  const destinations = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: <GaugeCircle />, open: () => setPage('dashboard') },
    ...(onOpenRelay ? [{ id: 'api-relay', group: 'relays' as const, label: t('nav.apiRelay'), icon: <Network />, keywords: 'relay api key 中转站 密钥配置 余额 额度 导入 测试连接', open: onOpenRelay }] : []),
    ...(codexAvailable ? [
      { id: 'codex-overview', label: t('nav.accounts'), icon: <Users />, keywords: 'accounts', open: () => openCodex('overview') },
      { id: 'codex-sessions', keywords: '聊天记录 找不到会话 会话管理 历史记录 复制会话 sessions history', label: t('codex.sessionManager.title'), icon: <MessagesSquare />, open: () => openCodex('sessions') },
      ...codexTools,
    ].map(item => ({ ...item, note: 'Codex' })) : []),
    ...platforms,
    ...sharedTools,
    { id: 'settings', keywords: '设置 偏好 外观 导航布局 更新 主题 settings theme update', label: t('nav.settings'), icon: <Settings />, open: () => setPage('settings') },
    { id: 'manual', keywords: '文档 帮助 说明 教程 manual help', label: t('nav.manual'), icon: <BookOpen />, open: () => setPage('manual') },
  ];
  const quickNavigation = <QuickNavigation expanded={layout === 'rail' || dock || showClassicLabels}
    destinations={destinations} onOpenRelay={onOpenRelay} />;
  const isMoreActive = !!currentEntryId && !sidebarMenuEntryIdSet.has(currentEntryId);
  const shouldLockActiveOnMore = showMore;

  const shouldShowUpdateActionEntry = updateActionState !== 'hidden'
    && (
      updateRemindersEnabled
      || updateActionState === 'downloading'
      || updateActionState === 'installing'
      || updateActionState === 'ready'
    );
  const recalculateClassicAdaptiveScale = useCallback(() => {
    if (!classic || typeof window === 'undefined') {
      setClassicAdaptiveScale((prev) => (prev === 1 ? prev : 1));
      setClassicNavNeedsScroll((prev) => (prev ? false : prev));
      return;
    }

    const navElement = sideNavRef.current;
    const navItemsElement = navItemsRef.current;
    const brandElement = brandRef.current;
    const bottomActionsElement = bottomActionsRef.current;

    if (!navElement || !navItemsElement || !brandElement || !bottomActionsElement) {
      return;
    }

    const parsePixel = (value: string): number => {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const currentScale = classicAdaptiveScale > 0 ? classicAdaptiveScale : 1;
    const navStyles = window.getComputedStyle(navElement);
    const navPaddingTop = parsePixel(navStyles.paddingTop);
    const navPaddingBottom = parsePixel(navStyles.paddingBottom);
    const navGap = parsePixel(navStyles.rowGap || navStyles.gap || '0');

    const navItemsStyles = window.getComputedStyle(navItemsElement);
    const navItemsPaddingTop = parsePixel(navItemsStyles.paddingTop);
    const navItemsPaddingBottom = parsePixel(navItemsStyles.paddingBottom);
    const navItemElements = Array.from(navItemsElement.children).filter(
      (node): node is HTMLElement => node instanceof HTMLElement,
    );
    let navItemsContentHeight = 0;
    if (navItemElements.length > 0) {
      const firstRect = navItemElements[0].getBoundingClientRect();
      const lastRect = navItemElements[navItemElements.length - 1].getBoundingClientRect();
      navItemsContentHeight = Math.max(0, lastRect.bottom - firstRect.top);
    }
    const navItemsRequiredHeight = navItemsPaddingTop + navItemsContentHeight + navItemsPaddingBottom;

    if (navItemsRequiredHeight <= 0) {
      return;
    }

    const sections: number[] = [
      brandElement.offsetHeight,
      navItemsRequiredHeight,
      bottomActionsElement.offsetHeight,
    ];
    if (updateEntryRef.current) {
      sections.unshift(updateEntryRef.current.offsetHeight);
    }

    const sectionsHeight = sections.reduce((sum, height) => sum + height, 0);
    const sectionsGap = Math.max(0, sections.length - 1) * navGap;
    const requiredScaledHeight = navPaddingTop + navPaddingBottom + sectionsHeight + sectionsGap;
    if (requiredScaledHeight <= 0) {
      return;
    }

    const requiredBaseHeight = requiredScaledHeight / currentScale;
    const availableHeight = window.innerHeight;
    if (availableHeight <= 0) {
      return;
    }

    const fitScale = Math.min(1, availableHeight / requiredBaseHeight);
    let nextScale = requiredBaseHeight <= availableHeight + 0.5
      ? 1
      : Math.max(CLASSIC_NAV_MIN_SCALE, fitScale);

    const currentOverflow = navItemsElement.scrollHeight - navItemsElement.clientHeight;
    if (currentOverflow > CLASSIC_NAV_SCROLL_EPSILON && navItemsElement.scrollHeight > 0) {
      const overflowFitScale = currentScale * (navItemsElement.clientHeight / navItemsElement.scrollHeight);
      if (Number.isFinite(overflowFitScale) && overflowFitScale > 0) {
        nextScale = Math.max(CLASSIC_NAV_MIN_SCALE, Math.min(nextScale, overflowFitScale));
      }
    }

    const updateScrollNeed = () => {
      const target = navItemsRef.current;
      if (!target) {
        return;
      }
      const overflow = target.scrollHeight - target.clientHeight;
      const shouldScroll = overflow > CLASSIC_NAV_SCROLL_EPSILON;

      if (
        shouldScroll
        && target.scrollHeight > 0
        && classicAdaptiveScale > CLASSIC_NAV_MIN_SCALE + CLASSIC_NAV_SCALE_EPSILON
      ) {
        const overflowFitScale = classicAdaptiveScale * (target.clientHeight / target.scrollHeight);
        if (Number.isFinite(overflowFitScale) && overflowFitScale > 0) {
          const correctedScale = Math.max(CLASSIC_NAV_MIN_SCALE, overflowFitScale);
          if (classicAdaptiveScale - correctedScale > CLASSIC_NAV_SCALE_EPSILON) {
            setClassicAdaptiveScale(Number(correctedScale.toFixed(5)));
            return;
          }
        }
      }

      setClassicNavNeedsScroll((prev) => (prev === shouldScroll ? prev : shouldScroll));
    };

    if (Math.abs(nextScale - classicAdaptiveScale) > CLASSIC_NAV_SCALE_EPSILON) {
      setClassicAdaptiveScale(Number(nextScale.toFixed(5)));
      window.requestAnimationFrame(updateScrollNeed);
      return;
    }

    updateScrollNeed();
  }, [classicAdaptiveScale, classic]);

  useLayoutEffect(() => {
    if (!classic || typeof window === 'undefined') {
      return;
    }
    recalculateClassicAdaptiveScale();
    const raf = window.requestAnimationFrame(recalculateClassicAdaptiveScale);
    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [
    classicCollapsed,
    classicScaleContentKey,
    classic,
    recalculateClassicAdaptiveScale,
    shouldShowUpdateActionEntry,
  ]);

  useEffect(() => {
    if (!classic || typeof window === 'undefined') {
      return;
    }
    const onResize = () => {
      recalculateClassicAdaptiveScale();
    };
    window.addEventListener('resize', onResize);

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
        recalculateClassicAdaptiveScale();
      })
      : null;

    if (resizeObserver) {
      if (sideNavRef.current) {
        resizeObserver.observe(sideNavRef.current);
      }
      if (navItemsRef.current) {
        resizeObserver.observe(navItemsRef.current);
      }
    }

    const mutationObserver = typeof MutationObserver !== 'undefined' && navItemsRef.current
      ? new MutationObserver(() => {
        recalculateClassicAdaptiveScale();
      })
      : null;

    if (mutationObserver && navItemsRef.current) {
      mutationObserver.observe(navItemsRef.current, {
        childList: true,
        subtree: true,
      });
    }

    return () => {
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [classic, recalculateClassicAdaptiveScale]);

  const classicMainIconSize = Math.max(14, Math.round(18 * classicAdaptiveScale));
  const classicBrandLogoIconSize = Math.max(14, Math.round(20 * classicAdaptiveScale));
  const classicHandleIconSize = Math.max(12, Math.round(16 * classicAdaptiveScale));

  const classicScaleStyle = isClassicLayout
    ? ({ '--side-nav-classic-adaptive-scale': classicAdaptiveScale } as CSSProperties)
    : undefined;

  const classicHandleStyle = ({
    '--side-nav-classic-adaptive-scale': classicAdaptiveScale,
    ...(classicHandleTop == null ? {} : { top: `${classicHandleTop}px` }),
  } as CSSProperties);

  const handleClassicLayoutEntryClick = useCallback(() => {
    if (hideClassicSwitchPrompt) {
      selectLayout('classic', setSideNavLayoutMode);
      return;
    }
    classicSwitchDontAskAgainRef.current = false;
    showModal({
      title: t('nav.switchClassicLayoutTitle', '切换至经典侧边栏布局'),
      description: t(
        'nav.switchClassicLayoutDesc',
        '经典布局会展示完整平台导航并支持折叠。你仍可在“设置 > 通用 > 侧边栏布局”中随时切换回原始布局。',
      ),
      width: 'sm',
      content: (
        <div className="side-nav-layout-switch-modal-content">
          <label className="side-nav-layout-switch-remember">
            <input
              type="checkbox"
              onChange={(event) => {
                classicSwitchDontAskAgainRef.current = event.target.checked;
              }}
            />
            <span>{t('nav.switchClassicLayoutDontAskAgain', '不再提示此引导')}</span>
          </label>
        </div>
      ),
      actions: [
        {
          id: 'classic-switch-cancel',
          label: t('common.cancel', '取消'),
          variant: 'secondary',
        },
        {
          id: 'classic-switch-confirm',
          label: t('nav.switchClassicLayoutConfirm', '立即切换'),
          variant: 'primary',
          onClick: () => {
            if (classicSwitchDontAskAgainRef.current) {
              setHideClassicSwitchPrompt(true);
            }
            selectLayout('classic', setSideNavLayoutMode);
          },
        },
      ],
    });
  }, [hideClassicSwitchPrompt, setHideClassicSwitchPrompt, setSideNavLayoutMode, showModal, t]);

  useLayoutEffect(() => {
    if (!classic || typeof window === 'undefined') {
      setClassicHandleTop(null);
      return;
    }

    const updateClassicHandleTop = () => {
      const rect = logoRef.current?.getBoundingClientRect();
      if (!rect) return;
      setClassicHandleTop(rect.top + rect.height / 2);
    };

    updateClassicHandleTop();
    const rafId = window.requestAnimationFrame(updateClassicHandleTop);
    const resizeObserver = typeof ResizeObserver !== 'undefined' && logoRef.current
      ? new ResizeObserver(() => {
        updateClassicHandleTop();
      })
      : null;

    if (resizeObserver && logoRef.current) {
      resizeObserver.observe(logoRef.current);
    }

    window.addEventListener('resize', updateClassicHandleTop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateClassicHandleTop);
      resizeObserver?.disconnect();
    };
  }, [classic, isClassicCollapsed, shouldShowUpdateActionEntry]);

  const handleLogoClick = useCallback(() => {
    if (hasBreakoutSession) {
      onEasterEggTriggerClick();
      return;
    }

    const newRocket: FlyingRocket = {
      id: rocketIdRef.current++,
      x: (Math.random() - 0.5) * 40,
    };

    setFlyingRockets((prev) => [...prev, newRocket]);

    setTimeout(() => {
      setFlyingRockets((prev) => prev.filter((rocket) => rocket.id !== newRocket.id));
    }, 1500);

    onEasterEggTriggerClick();
  }, [hasBreakoutSession, onEasterEggTriggerClick]);

  useEffect(() => {
    if (!showMore) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containsWithScrollbar(morePopoverRef.current, target)) return;
      if (containsWithScrollbar(moreButtonRef.current, target)) return;
      setShowMore(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMore]);

  useEffect(() => {
    if (!showMore) return;

    const updatePopoverPosition = () => {
      const button = moreButtonRef.current;
      const nav = button?.closest('.side-nav, .flight-dock');
      const popover = morePopoverRef.current;
      if (!button || !nav || !popover) return;

      const navRect = nav.getBoundingClientRect();
      const buttonRect = button.getBoundingClientRect();
      const safeTop = 52;
      const safeBottom = 16;
      const popoverHeight = Math.max(180, popover.offsetHeight);
      if (dock) {
        const maxHeight = Math.max(120, navRect.top - safeTop - 10);
        setMorePopoverPosition({
          top: Math.max(safeTop, navRect.top - Math.min(maxHeight, popoverHeight) - 10),
          left: Math.max(12, Math.min(buttonRect.right - popover.offsetWidth, window.innerWidth - popover.offsetWidth - 12)),
          maxHeight,
        });
        return;
      }
      const preferredTop = buttonRect.top + buttonRect.height / 2 - popoverHeight / 2;
      const maxTop = Math.max(safeTop, window.innerHeight - safeBottom - popoverHeight);
      const top = Math.max(safeTop, Math.min(preferredTop, maxTop));
      const maxHeight = Math.max(180, window.innerHeight - top - safeBottom);

      setMorePopoverPosition({
        top,
        left: navRect.right - 1,
        maxHeight,
      });
    };

    updatePopoverPosition();
    const rafId = window.requestAnimationFrame(updatePopoverPosition);
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    const resizeObserver = typeof ResizeObserver !== 'undefined' && morePopoverRef.current
      ? new ResizeObserver(() => {
        updatePopoverPosition();
      })
      : null;
    if (resizeObserver && morePopoverRef.current) {
      resizeObserver.observe(morePopoverRef.current);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
      resizeObserver?.disconnect();
    };
  }, [showMore, isClassicLayout, dock]);

  const clampedUpdateProgress = Math.max(0, Math.min(100, Math.round(updateProgress)));
  const updateVisualState = updateActionState === 'ready'
    ? 'restart'
    : updateActionState === 'downloading' || updateActionState === 'installing'
      ? 'progress'
      : 'update';
  const updateEntryTitle = updateActionState === 'downloading'
    ? t('update_notification.downloading', '下载中...')
    : updateActionState === 'installing'
      ? t('nav.quickUpdate.installing', '安装中')
      : updateActionState === 'ready'
        ? t('nav.quickUpdate.restart', '重启')
        : t('nav.quickUpdate.update', '更新');
  const updateEntryText = updateActionState === 'ready'
    ? t('nav.quickUpdate.restart', '重启')
    : t('nav.quickUpdate.update', '更新');

  const morePopoverContent = showMore ? (
    <div
      className={`side-nav-more-popover${isClassicLayout ? ' side-nav-more-popover-classic' : ''}`}
      ref={morePopoverRef}
      style={{ position: 'fixed', top: `${morePopoverPosition.top}px`, left: `${morePopoverPosition.left}px`, maxHeight: `${morePopoverPosition.maxHeight}px`, transform: 'none' }}
    >
      <div className="side-nav-more-title">{t('nav.morePlatforms', '更多平台')}</div>
      <div className="side-nav-more-list">
        {moreMenuEntries.map((entry) => {
          const active = entry.kind === 'api-relay'
            ? currentEntryId === entry.id
            : isClassicLayout
              ? currentEntryId === entry.id
              : !!currentPlatformId && entry.platformIds.includes(currentPlatformId);
          const showGroupParent =
            !entry.group || !sidebarMenuEntryIdSet.has(entry.id);
          return (
            <div className="side-nav-more-group" key={entry.id}>
              {(isClassicLayout || showGroupParent) && (
                <button
                  className={`side-nav-more-item ${active ? 'active' : ''}`}
                  onClick={() => {
                    navigateToEntry(entry);
                    setShowMore(false);
                  }}
                >
                  <span className="side-nav-more-item-icon">{renderEntryIcon(entry, 16)}</span>
                  <span className="side-nav-more-item-label">{entry.label}</span>
                  {entry.hidden && (
                    <span className="side-nav-more-item-badge">
                      {t('platformLayout.hiddenBadge', '已隐藏')}
                    </span>
                  )}
                </button>
              )}

              {!isClassicLayout && entry.group && entry.platformIds.length > (showGroupParent ? 1 : 0) && (
                <div className={`side-nav-more-sub-list${showGroupParent ? '' : ' is-flat'}`}>
                  {entry.platformIds.map((platformId) => {
                    const icon = resolveGroupChildIcon(entry.group!, platformId);
                    const label = resolveGroupChildName(
                      entry.group!,
                      platformId,
                      getPlatformLabel(platformId, t),
                    );
                    return (
                      <button
                        key={`${entry.id}:${platformId}`}
                        className={`${
                          showGroupParent ? 'side-nav-more-sub-item' : 'side-nav-more-item'
                        } ${currentPlatformId === platformId ? 'active' : ''}`}
                        onClick={() => {
                          navigateToPlatform(platformId);
                          setShowMore(false);
                        }}
                      >
                        <span className={showGroupParent ? 'side-nav-more-sub-item-icon' : 'side-nav-more-item-icon'}>
                          {icon.iconKind === 'custom' && icon.iconCustomDataUrl ? (
                            <img
                              src={icon.iconCustomDataUrl}
                              alt={label}
                              className="side-nav-group-icon"
                              style={{ width: showGroupParent ? 14 : 16, height: showGroupParent ? 14 : 16 }}
                            />
                          ) : (
                            renderPlatformIcon(icon.iconPlatformId, showGroupParent ? 14 : 16)
                          )}
                        </span>
                        <span className={showGroupParent ? 'side-nav-more-sub-item-label' : 'side-nav-more-item-label'}>
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button
        className="side-nav-more-manage"
        onClick={() => {
          setShowMore(false);
          onOpenPlatformLayout();
        }}
      >
        <SlidersHorizontal size={14} />
        <span>{t('platformLayout.openFromMore', '管理平台布局')}</span>
      </button>
    </div>
  ) : null;

  const updates = <>
    {!appUpdatesEnabled && <ReleaseButton />}
    {shouldShowUpdateActionEntry && <button type="button" title={updateEntryTitle} aria-label={updateEntryTitle}
      disabled={updateActionState === 'installing'} onClick={onUpdateActionClick}>
      {updateActionState === 'downloading' ? clampedUpdateProgress + '%' : updateEntryText}
    </button>}
  </>;

  if (layout === 'rail') {
    return <nav className="flight-shell side-nav workbench-shell" ref={sideNavRef} data-compact={compact}>
      <WorkbenchNavigation page={page} setPage={setPage} platforms={platforms} currentPlatform={currentPlatformId}
        codexTools={codexTools} sharedTools={sharedTools} openCodex={openCodex} onOpenRelay={onOpenRelay}
        onOpenPlatformLayout={onOpenPlatformLayout} onLogoClick={onEasterEggTriggerClick}
        quickNavigation={quickNavigation} updates={updates} />
    </nav>;
  }

  if (dock) {
    return <nav className="flight-shell side-nav" ref={sideNavRef}>
      <div className="flight-bar">
        <button type="button" className="flight-brand" title={APP_DISPLAY_NAME} onClick={() => setPage('dashboard')}>
          <svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true">
            <g transform="rotate(-30 20 20)">
              <circle cx="20" cy="20" r="13" fill="#9775fa"/>
              <ellipse cx="20" cy="20" rx="19" ry="5" stroke="currentColor" strokeWidth="2.2" fill="none"/>
              <path d="M7 20a13 13 0 1 1 26 0" fill="#b89bff"/>
            </g>
            <path d="M34 0l1.4 4.6L40 6l-4.6 1.4L34 12l-1.4-4.6L28 6l4.6-1.4Z" fill="#fc8957"/>
          </svg>
          <strong>Cockpit Tools</strong><small>Multi-Relay</small>
        </button>
        {quickNavigation}
        <div className="flight-tools">
          {updates}
          <button title={t('codex.proxy.management')} onClick={() => openProxyManagement()}><Globe2/></button>
          <button title={t('nav.2faManager')} aria-current={page === '2fa' ? 'page' : undefined} onClick={() => setPage('2fa')}><ShieldCheck/></button>
          <button title={t('nav.logs')} onClick={onOpenLogViewer}><FileText/></button>
          <button title={t('nav.sideMode')} onClick={switchDock}><PanelLeftOpen/></button>
          <button title={t('nav.settings')} aria-current={page === 'settings' ? 'page' : undefined} onClick={() => setPage('settings')}><Settings/></button>
        </div>
      </div>
      <div className="flight-dock">
        <div className="nav-items" ref={navItemsRef}
          onWheel={event => {
            if (event.deltaY && !event.deltaX && !event.ctrlKey) event.currentTarget.scrollLeft += event.deltaY;
          }}>
          {[{ id: 'dashboard', icon: <GaugeCircle size={22}/>, label: t('nav.dashboard'), current: page === 'dashboard', go: () => setPage('dashboard') },
            ...sidebarMenuEntries.map(entry => ({
              id: entry.id, icon: renderEntryIcon(entry, 22), label: entry.label,
              current: currentEntryId === entry.id, go: () => navigateToEntry(entry),
            }))].map(item =>
            <button type="button" key={item.id} className={'nav-item' + (item.current ? ' active' : '')}
              title={item.label} aria-current={item.current ? 'page' : undefined} onClick={item.go}>
              <span>{item.icon}</span><em>{item.label}</em>
            </button>)}
        </div>
        <button className={'flight-more' + (isMoreActive || showMore ? ' active' : '')}
          title={t('nav.morePlatforms')} ref={moreButtonRef} aria-expanded={showMore}
          onClick={() => setShowMore(value => !value)}><LayoutGrid size={21}/></button>
      </div>
      {morePopoverContent && createPortal(morePopoverContent, document.body)}
    </nav>;
  }

  return (
    <>
      <nav
        ref={sideNavRef}
        style={classicScaleStyle}
        className={`side-nav${isClassicLayout ? ' side-nav-classic' : ''}${isClassicCollapsed ? ' side-nav-classic-collapsed' : ''}`}
      >
      {shouldShowUpdateActionEntry && (
        <div className="side-nav-update-entry" ref={updateEntryRef}>
          <button
            type="button"
            className={`side-nav-update-btn is-${updateVisualState}`}
            onClick={onUpdateActionClick}
            title={updateEntryTitle}
            disabled={updateActionState === 'installing'}
          >
            {updateActionState === 'downloading' ? (
              <span className="side-nav-update-progress-lr">
                <span
                  className={`side-nav-update-progress-fill${clampedUpdateProgress >= 100 ? ' is-full' : ''}`}
                  style={{ width: `${clampedUpdateProgress}%` }}
                >
                  <span className="side-nav-update-progress-ripple side-nav-update-progress-ripple-a" />
                  <span className="side-nav-update-progress-ripple side-nav-update-progress-ripple-b" />
                </span>
                <span className="side-nav-update-progress-percent">{clampedUpdateProgress}%</span>
              </span>
            ) : updateActionState === 'installing' ? (
              <span className="side-nav-update-text">{t('nav.quickUpdate.installing', '安装中')}</span>
            ) : (
              <span className="side-nav-update-text">
                {updateEntryText}
              </span>
            )}
          </button>
        </div>
      )}

      <div className="nav-brand" ref={brandRef} style={{ position: 'relative', zIndex: 10 }}>
        <div className="side-nav-brand-main">
          <div
            ref={logoRef}
            className={`brand-logo rocket-easter-egg${hasBreakoutSession ? ' rocket-easter-egg-active' : ''}`}
            onClick={handleLogoClick}
            title={hasBreakoutSession ? t('breakout.resumeGameNav', '继续游戏') : undefined}
          >
            <svg aria-hidden="true" className="orbit-logo" viewBox="0 0 40 40" width={isClassicLayout ? classicBrandLogoIconSize + 16 : 32}>
              <g transform="rotate(-30 20 20)">
                <circle cx="20" cy="20" r="13" fill="#c6b9ff"/>
                <path d="M1 20a19 5 0 1 0 38 0" stroke="#19162e" strokeWidth="4" fill="none"/>
                <ellipse cx="20" cy="20" rx="19" ry="5" stroke="#ffbe9d" strokeWidth="2" fill="none"/>
                <path d="M7 20a13 13 0 1 1 26 0" fill="#d9d1ff"/>
              </g>
              <path d="M34 0l1.4 4.6L40 6l-4.6 1.4L34 12l-1.4-4.6L28 6l4.6-1.4Z" fill="#ffe399"/>
            </svg>
            {hasBreakoutSession && <span className="rocket-session-indicator" aria-hidden="true" />}
            {!hasBreakoutSession && easterEggClickCount > 0 && (
              <span className="rocket-click-count">{easterEggClickCount}</span>
            )}
          </div>

          {isClassicLayout && !isClassicCollapsed && (
            <div className="side-nav-brand-title" title={APP_DISPLAY_NAME}>
              {APP_DISPLAY_NAME.startsWith('Cockpit Tools ') ? <>Cockpit Tools<small>{APP_DISPLAY_NAME.slice(14)}</small></> : APP_DISPLAY_NAME}
            </div>
          )}
        </div>

        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        >
          {flyingRockets.map((rocket) => (
            <span
              key={rocket.id}
              className="flying-rocket"
              style={{ '--rocket-x': `${rocket.x}px` } as CSSProperties}
            >
              🚀
            </span>
          ))}
        </div>

      </div>

      <div
        className={`nav-items${isClassicLayout && !classicNavNeedsScroll ? ' nav-items-no-scroll' : ''}`}
        ref={navItemsRef}
      >
        {quickNavigation}
        <button
          className={`nav-item ${page === 'dashboard' && !shouldLockActiveOnMore ? 'active' : ''}`}
          aria-current={page === 'dashboard' ? 'page' : undefined}
          onClick={() => setPage('dashboard')}
          title={t('nav.dashboard')}
        >
          <GaugeCircle size={isClassicLayout ? classicMainIconSize : 20} />
          {showClassicLabels ? (
            <span className="nav-item-text">{t('nav.dashboard')}</span>
          ) : !isClassicLayout ? (
            <span className="tooltip">{t('nav.dashboard')}</span>
          ) : null}
        </button>

        {sidebarMenuEntries.map((entry) => {
          const active = currentEntryId === entry.id && !shouldLockActiveOnMore;
          return (
            <button
              key={entry.id}
              className={`nav-item ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => navigateToEntry(entry)}
              title={entry.label}
            >
              {renderEntryIcon(entry, isClassicLayout ? classicMainIconSize : 20)}
              {showClassicLabels ? (
                <span className="nav-item-text">{entry.label}</span>
              ) : !isClassicLayout ? (
                <span className="tooltip">{entry.label}</span>
              ) : null}
            </button>
          );
        })}

        <button
          ref={moreButtonRef}
          className={`nav-item ${showMore || isMoreActive ? 'active' : ''}`}
          onClick={() => setShowMore((prev) => !prev)}
          title={t('nav.morePlatforms', '更多平台')}
        >
          <LayoutGrid size={isClassicLayout ? classicMainIconSize : 20} />
          {showClassicLabels ? (
            <span className="nav-item-text">{t('nav.morePlatforms', '更多平台')}</span>
          ) : !isClassicLayout ? (
            <span className="tooltip">{t('nav.morePlatforms', '更多平台')}</span>
          ) : null}
        </button>

        {morePopoverContent && (
          typeof document !== 'undefined'
            ? createPortal(morePopoverContent, document.body)
            : morePopoverContent
        )}

      </div>

      {isClassicLayout && (
        <div className="nav-bottom-actions" ref={bottomActionsRef}>
          <button type="button" className="nav-item" onClick={switchDock} title={t('nav.dockMode')}>
            <PanelBottom size={classicMainIconSize}/>
            {showClassicLabels && <span className="nav-item-text">{t('nav.dockMode')}</span>}
          </button>


          <button
            className={`nav-item ${page === 'proxy-management' ? 'active' : ''}`}
            onClick={() => openProxyManagement()}
            title={t('codex.proxy.management')}
          >
            <Globe2 size={classicMainIconSize} />
            {showClassicLabels && <span className="nav-item-text">{t('codex.proxy.management')}</span>}
          </button>
          <button
            className={`nav-item ${page === '2fa' && !shouldLockActiveOnMore ? 'active' : ''}`}
            onClick={() => setPage('2fa')}
            title={t('nav.2faManager', '2FA / MFA 管理')}
          >
            <ShieldCheck size={isClassicLayout ? classicMainIconSize : 20} />
            {showClassicLabels ? (
              <span className="nav-item-text">{t('nav.2faManager', '2FA / MFA 管理')}</span>
            ) : null}
          </button>

          <button
            className="nav-item"
            onClick={onOpenLogViewer}
            title={t('nav.logs', '日志')}
          >
            <FileText size={isClassicLayout ? classicMainIconSize : 20} />
            {showClassicLabels ? (
              <span className="nav-item-text">{t('nav.logs', '日志')}</span>
            ) : null}
          </button>

          <button
            className={`nav-item ${page === 'settings' && !shouldLockActiveOnMore ? 'active' : ''}`}
            onClick={() => setPage('settings')}
            title={t('nav.settings')}
          >
            <Settings size={isClassicLayout ? classicMainIconSize : 20} />
            {showClassicLabels ? (
              <span className="nav-item-text">{t('nav.settings')}</span>
            ) : null}
          </button>
        </div>
      )}

      {!isClassicLayout && (
        <>
          <div className="nav-footer">
            <button
              className={`nav-item ${page === 'proxy-management' ? 'active' : ''}`}
              onClick={() => openProxyManagement()}
              title={t('codex.proxy.management')}
            >
              <Globe2 size={20} />
              <span className="tooltip">{t('codex.proxy.management')}</span>
            </button>
            <button
              className={`nav-item ${page === '2fa' && !shouldLockActiveOnMore ? 'active' : ''}`}
              onClick={() => setPage('2fa')}
              title={t('nav.2faManager', '2FA / MFA 管理')}
            >
              <ShieldCheck size={20} />
              <span className="tooltip">{t('nav.2faManager', '2FA / MFA 管理')}</span>
            </button>
            <button
              className={`nav-item ${page === 'settings' && !shouldLockActiveOnMore ? 'active' : ''}`}
              onClick={() => setPage('settings')}
              title={t('nav.settings')}
            >
              <Settings size={20} />
              <span className="tooltip">{t('nav.settings')}</span>
            </button>
          </div>

          <button
            type="button"
            className="side-nav-layout-switch-trigger"
            onClick={handleClassicLayoutEntryClick}
            aria-label={t('nav.switchClassicLayoutEntry', '切换到经典布局')}
          >
            <ChevronDown size={16} />
            <span className="tooltip">{t('nav.switchClassicLayoutEntry', '切换到经典布局')}</span>
          </button>
        </>
      )}

      </nav>

      {isClassicLayout && (
        <button
          type="button"
          className={`side-nav-classic-handle${isClassicCollapsed ? ' side-nav-classic-handle-collapsed' : ''}`}
          onClick={onToggleClassicCollapsed}
          style={classicHandleStyle}
          title={
            classicCollapsed
              ? t('nav.expandSidebar', '展开侧边栏')
              : t('nav.collapseSidebar', '收起侧边栏')
          }
          aria-label={
            classicCollapsed
              ? t('nav.expandSidebar', '展开侧边栏')
              : t('nav.collapseSidebar', '收起侧边栏')
          }
        >
          {classicCollapsed
            ? <PanelLeftOpen size={classicHandleIconSize} />
            : <PanelLeftClose size={classicHandleIconSize} />}
        </button>
      )}
    </>
  );
}
