import type { AnnouncementState } from '../types/announcement';

export function isRelayPromotion(...values: unknown[]): boolean {
  return values.some(value => typeof value === 'string' && /apikey[._-]?(?:fun|fan)\b/i.test(value));
}

export function withoutRelayPromotions(state: AnnouncementState): AnnouncementState {
  const blocked = new Set(
    [...state.announcements, ...(state.popupAnnouncement ? [state.popupAnnouncement] : [])]
      .filter(a => isRelayPromotion(a.id, a.title, a.summary, a.action?.target, a.action?.label)
        || (isRelayPromotion(a.content) && /aff=|注册|优惠|充值|折扣|discount|promotion/i.test(a.content)))
      .map(a => a.id),
  );
  return {
    announcements: state.announcements.filter(a => !blocked.has(a.id)),
    unreadIds: state.unreadIds.filter(id => !blocked.has(id)),
    popupAnnouncement: state.popupAnnouncement && blocked.has(state.popupAnnouncement.id)
      ? null : state.popupAnnouncement,
  };
}
