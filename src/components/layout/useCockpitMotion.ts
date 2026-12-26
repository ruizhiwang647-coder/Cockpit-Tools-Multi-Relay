import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

function reduced() {
  return document.documentElement.dataset.reducedMotion === 'true'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Slide the highlight from the previous item, including keyboard-driven navigation.
export function useCockpitMotion(nav: RefObject<HTMLElement | null>, page: string) {
  const last = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('.nav-items .nav-item.active') ?? null;
    const dock = nav.current?.classList.contains('flight-shell');
    if (dock && current) current.scrollIntoView({ block:'nearest', inline:'nearest' });
    const previous = last.current;
    last.current = current;
    if (!previous?.isConnected || !current || previous === current || reduced()) return;
    const offset = dock ? previous.offsetLeft - current.offsetLeft : previous.offsetTop - current.offsetTop;
    const axis = dock ? 'translateX(' : 'translateY(';
    current.animate([{ transform: axis + offset + 'px)' }, { transform: 'translateY(0)' }],
      { duration: 390, easing: 'cubic-bezier(.18,.83,.24,1.1)', pseudoElement: '::before' });
  }, [nav, page]);

  useEffect(() => {
    const selector = '.btn, .filter-tab, .header-action-btn, .apikey-fun-key-select, .relay-model-default, .orbit-stepper button, .dashboard-summary button, .card-footer-action, .quick-jump-trigger';
    function press(event: PointerEvent) {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      const target = event.target.closest<HTMLElement>(selector);
      if (!target || target.matches(':disabled') || reduced()) return;
      const rect = target.getBoundingClientRect();
      if (target.classList.contains('filter-tab')) {
        const active = target.parentElement?.querySelector<HTMLElement>('.filter-tab.active');
        if (active && active !== target) {
          target.style.setProperty('--from-tab', active.getBoundingClientRect().left - rect.left + 'px');
        }
      }
      // Keep ink out of React-owned buttons and clip to the exact hit area.
      if (target.closest('dialog')) return;
      const ink = document.createElement('div');
      ink.setAttribute('aria-hidden','true');
      Object.assign(ink.style, {
        pointerEvents: 'none', position: 'fixed', overflow: 'hidden', zIndex: '2147483646',
        top: rect.top + 'px', left: rect.left + 'px', width: rect.width + 'px', height: rect.height + 'px',
        borderRadius: getComputedStyle(target).borderRadius, background: 'currentColor', color: getComputedStyle(target).color,
      });
      document.body.append(ink);
      const origin = ' at ' + (event.clientX - rect.left) + 'px ' + (event.clientY - rect.top) + 'px)';
      const wave = ink.animate([
        { clipPath: 'circle(0px' + origin, opacity: .22 },
        { clipPath: 'circle(115%' + origin, opacity: 0 },
      ], { duration: 440, easing: 'ease-out' });
      wave.onfinish = wave.oncancel = () => ink.remove();
    }
    function pointer(event: PointerEvent) {
      if (event.pointerType === 'touch' || !(event.target instanceof Element)) return;
      const card = event.target.closest<HTMLElement>('.identity-pass, .codex-provider-card, .apikey-fun-key-item, .account-mini-card, .stat-card, .relay-model-row');
      if (!card || reduced()) return;
      const bounds = card.getBoundingClientRect();
      card.style.setProperty('--light-x', Math.round(event.clientX - bounds.left) + 'px');
      card.style.setProperty('--light-y', Math.round(event.clientY - bounds.top) + 'px');
    }
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointermove', pointer, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointermove', pointer);
    };
  }, []);
}
