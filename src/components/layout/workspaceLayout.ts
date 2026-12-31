import { useSyncExternalStore } from 'react';
import type { SideNavLayoutMode } from '../../stores/useSideNavLayoutStore';

export type NavigationStyle = 'rail' | 'dock' | SideNavLayoutMode;
const layoutKey = 'cockpit.dock';
const densityKey = 'cockpit.rail.compact';
const change = 'cockpit:frame-style';

export function resolveNavigation(mode: SideNavLayoutMode, saved: string | null): NavigationStyle {
  if (mode === 'original') return 'original';
  // Keep both explicit choices made before v1.6.0. No migration on launch.
  if (saved === 'on') return 'dock';
  if (saved === 'off') return 'classic';
  return 'rail';
}

function subscribe(listener: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === layoutKey || event.key === densityKey || event.key === null) listener();
  };
  window.addEventListener('storage', sync);
  window.addEventListener(change, listener);
  return () => {
    window.removeEventListener('storage', sync);
    window.removeEventListener(change, listener);
  };
}

export function useWorkspaceLayout(mode: SideNavLayoutMode) {
  const layout = useSyncExternalStore(subscribe, () => resolveNavigation(mode, localStorage.getItem(layoutKey)));
  const compact = useSyncExternalStore(subscribe, () => localStorage.getItem(densityKey) === '1');
  return { layout, compact };
}

export function selectLayout(layout: NavigationStyle, setMode: (mode: SideNavLayoutMode) => void) {
  if (layout !== 'original') {
    localStorage.setItem(layoutKey, layout === 'dock' ? 'on' : layout === 'classic' ? 'off' : 'rail');
  }
  setMode(layout === 'original' ? 'original' : 'classic');
  window.dispatchEvent(new Event(change));
}

export function setCompactLayout(enabled: boolean) {
  localStorage.setItem(densityKey, enabled ? '1' : '0');
  window.dispatchEvent(new Event(change));
}
