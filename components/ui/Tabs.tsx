'use client';

import { motion } from 'framer-motion';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabDef<T extends string> {
  id: T;
  label: ReactNode;
  badge?: ReactNode;
}

/** ARIA tablist with arrow-key navigation and an animated underline. */
export function TabList<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  variant = 'underline',
}: {
  tabs: TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  idPrefix: string;
  variant?: 'underline' | 'pill';
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const layoutId = useId();

  const onKey = (e: KeyboardEvent, i: number) => {
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next]!.id);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'flex gap-1 overflow-x-auto',
        variant === 'underline' ? 'border-b border-line' : 'rounded-full bg-soft p-1',
      )}
    >
      {tabs.map((t, i) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${idPrefix}-tab-${t.id}`}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-medium transition-colors',
              variant === 'underline' ? 'px-3 pb-3 pt-2 sm:px-4' : 'rounded-full px-3 py-1.5',
              active ? (variant === 'underline' ? 'text-accent' : 'text-ink') : 'text-muted hover:text-ink',
            )}
          >
            {variant === 'pill' && active ? (
              <motion.span layoutId={layoutId} className="absolute inset-0 rounded-full bg-card shadow-sm" />
            ) : null}
            <span className="relative">{t.label}</span>
            {t.badge ? <span className="relative">{t.badge}</span> : null}
            {variant === 'underline' && active ? (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent"
                transition={{ type: 'spring', stiffness: 500, damping: 40 }}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
