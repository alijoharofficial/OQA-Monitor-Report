'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Tooltip on hover, keyboard focus or tap. The trigger is a real button so it
 * is reachable by keyboard; the text is linked with aria-describedby.
 */
export function Tooltip({
  content,
  children,
  label,
  className,
  side = 'top',
  align = 'center',
  onActivate,
  buttonClassName,
}: {
  content: ReactNode;
  children: ReactNode;
  /** Accessible name for the trigger when children are only an icon. */
  label?: string;
  className?: string;
  side?: 'top' | 'bottom';
  /** Use 'end' for triggers near the right edge so the tip stays on screen. */
  align?: 'center' | 'start' | 'end';
  /** Extra action on click (e.g. seek the player to a timeline marker). */
  onActivate?: () => void;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className={cn('relative inline-flex', className)}
      // Hover only for a real mouse; touch screens open on tap and close on an outside tap.
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => {
          // A tap fires hover and focus first, so toggling here would close it
          // straight away on touch screens. Open it; outside click and Esc close it.
          if (onActivate) onActivate();
          else setOpen(true);
        }}
        className={cn('inline-flex items-center rounded-md', buttonClassName)}
      >
        {children}
      </button>
      <span
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-40 w-max max-w-[16rem] rounded-lg bg-ink px-2.5 py-1.5 text-xs font-normal leading-snug text-white shadow-pop',
          side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
          align === 'end' ? 'right-0' : align === 'start' ? 'left-0' : 'left-1/2 -translate-x-1/2',
          open ? 'tooltip-in' : 'hidden',
        )}
      >
        {content}
      </span>
    </span>
  );
}
