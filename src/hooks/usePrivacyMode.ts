import { useSyncExternalStore } from 'react';
import { subscribeDurableUiSetting } from '../utils/durableUiSettings';
import { isPrivacyModeEnabledByDefault } from '../utils/privacy';

function subscribe(listener: () => void) {
  return subscribeDurableUiSetting('agtools.privacy_mode_enabled', listener);
}

// The pre-hydration value is private. Update every surface together once the
// persisted setting arrives or a user toggles it in another part of the app.
export function usePrivacyMode() {
  return useSyncExternalStore(subscribe, isPrivacyModeEnabledByDefault);
}
