import { isRelayPromotion } from '../utils/relayPromotions';
import { create } from 'zustand';
import type { SponsorModuleState } from '../types/sponsor';
import {
  forceRefreshSponsorModuleState,
  getSponsorModuleState,
  syncSponsorRoutes,
} from '../services/sponsorService';

const EMPTY_STATE: SponsorModuleState = {
  sponsorModule: null,
};

interface SponsorStoreState {
  state: SponsorModuleState;
  loading: boolean;
  initialized: boolean;
  fetchState: (force?: boolean) => Promise<SponsorModuleState>;
}

export const useSponsorStore = create<SponsorStoreState>((set) => ({
  state: EMPTY_STATE,
  loading: false,
  initialized: false,

  fetchState: async (force = false) => {
    set({ loading: true });
    try {
      const raw = force
        ? await forceRefreshSponsorModuleState()
        : await getSponsorModuleState();
      const sponsors = raw.sponsorModule?.sponsors.filter(item => !isRelayPromotion(
        item.id, item.name, item.url, item.integration?.baseUrl, item.integration?.apiKeyUrl,
      ));
      const nextState = { sponsorModule: raw.sponsorModule && sponsors?.length
        ? { ...raw.sponsorModule, sponsors } : null };
      set({ state: nextState, loading: false, initialized: true });
      if (nextState.sponsorModule) {
        void syncSponsorRoutes()
          .then((summary) => {
            if (summary.changed) {
              window.dispatchEvent(new CustomEvent('sponsor-routes-updated'));
            }
          })
          .catch((error) => {
            console.warn('同步赞助商线路失败:', error);
          });
      }
      return nextState;
    } catch (error) {
      console.error('加载赞助商模块失败:', error);
      set({ state: EMPTY_STATE, loading: false, initialized: true });
      return EMPTY_STATE;
    }
  },
}));
