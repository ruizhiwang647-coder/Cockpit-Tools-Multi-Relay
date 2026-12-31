import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useEscCloseTopmost } from '../../hooks/useEscClose';
import { containsWithScrollbar } from '../../utils/scrollbarContainment';

interface Props {
  label: string;
  hint: string;
  icon?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

/** A disclosure of native buttons. Tab keeps its normal order, including after the last tool. */
export function CodexToolMenu({ label, hint, icon, open, onOpenChange, children }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const fromEnd = useRef(false);
  const buttons = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);

  function close() {
    // Give any dialog opened by this action a return target that stays mounted.
    trigger.current?.focus({ preventScroll: true });
    onOpenChange(false);
  }
  useEscCloseTopmost(open, close, root);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !containsWithScrollbar(root.current, event.target)) onOpenChange(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, onOpenChange]);

  useLayoutEffect(() => {
    const anchor = trigger.current;
    const popup = panel.current;
    if (!open || !anchor || !popup) return;
    const place = () => {
      const box = anchor.getBoundingClientRect();
      const above = box.top - 16;
      const below = window.innerHeight - box.bottom - 16;
      const up = below < popup.scrollHeight && above > below;
      popup.style.bottom = up ? 'calc(100% + 6px)' : 'auto';
      popup.style.top = up ? 'auto' : 'calc(100% + 6px)';
      popup.style.maxHeight = Math.max(0, up ? above : below) + 'px';
      const left = Math.min(box.left, window.innerWidth - popup.offsetWidth - 10);
      popup.style.left = Math.max(10, left) - box.left + 'px';
    };
    place();
    const items = buttons();
    (items[fromEnd.current ? items.length - 1 : 0] ?? anchor).focus();
    fromEnd.current = false;
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return;
    const key = event.key;
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && !(open && (key === 'Home' || key === 'End'))) return;
    event.preventDefault();
    if (!open) {
      fromEnd.current = key === 'ArrowUp';
      onOpenChange(true);
      return;
    }
    const items = buttons();
    if (!items.length) return;
    const index = items.findIndex(item => item === event.target);
    const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1
      : key === 'ArrowUp' ? (index <= 0 ? items.length - 1 : index - 1) : (index + 1) % items.length;
    items[next].focus();
  }

  return (
    <div className="codex-tool-menu" ref={root} onKeyDown={navigate}
      onBlur={event => {
        if (open && event.relatedTarget instanceof Node && !containsWithScrollbar(root.current, event.relatedTarget)) {
          onOpenChange(false);
        }
      }}>
      <button ref={trigger} className="btn btn-secondary" type="button" title={hint}
        aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => onOpenChange(!open)}>
        {icon}{label}<ChevronDown size={14} className="codex-tool-caret" />
      </button>
      {open && <div className="codex-tool-panel" ref={panel} role="group" aria-label={label} id={id}
        onClick={event => {
          if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) close();
        }}>
        {children}
      </div>}
    </div>
  );
}
