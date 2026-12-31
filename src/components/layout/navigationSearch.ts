export type NavigationGroup = 'tools' | 'platforms' | 'relays';
export interface NavigationTarget {
  label: string;
  note?: string;
  keywords?: string;
  group?: NavigationGroup;
}

// Only index the same safe text that is available in the menu. Do not pass
// account objects, credentials, or unmasked relay data to this helper.
const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s_.-]+/g, '');

export function matchNavigation<T extends NavigationTarget>(items: T[], query: string, group?: NavigationGroup): T[] {
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  return items.filter(item => {
    if (group && (item.group ?? 'tools') !== group) return false;
    if (!terms.length) return true;
    const fields = [item.label, item.note, item.keywords].map(value => normalize(value || ''));
    return terms.every(term => fields.some(field => field.includes(term)));
  });
}
