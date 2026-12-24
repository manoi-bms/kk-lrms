// Search a HOSxP list by name and commit its code: what is typed is only a
// search, the picked row is what gets saved.
'use client';

import { useEffect, useRef, useState } from 'react';
import { AnchoredDropdown } from './AnchoredDropdown';
import { FORM_INPUT } from './DrawerForm';
import { LookupNote } from './LookupNote';

export interface LookupItem {
  /** What the nurse reads: the drug's name, or how it is given. */
  primary: string;
  /** Its code, small. */
  secondary: string;
  /** The code that is saved. */
  payload: string;
}

export interface LookupPickerProps {
  ariaLabel: string;
  placeholder: string;
  initialQuery: string;
  fetch: (q: string) => Promise<LookupItem[]>;
  onPick: (item: LookupItem) => void;
}

// TODO(constitution-III): consolidate onto shared/LookupAutocomplete — see
// docs/superpowers/plans/2026-07-13-robustness-c-concurrency-ops-quality.md C7
export function LookupPicker({
  ariaLabel,
  placeholder,
  initialQuery,
  fetch,
  onPick,
}: LookupPickerProps) {
  const [query, setQuery] = useState(initialQuery);
  const [items, setItems] = useState<LookupItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [lastPicked, setLastPicked] = useState(initialQuery);

  // Derived visible list — search is "active" only when there's a trimmed
  // query that doesn't equal the last picked value; no effect-driven clear.
  const trimmed = query.trim();
  const searchActive = trimmed.length > 0 && trimmed !== lastPicked;
  const visibleItems = searchActive ? items : [];

  useEffect(() => {
    if (!searchActive) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(trimmed)
        .then((rows) => {
          if (cancelled) return;
          setItems(rows);
          setFailed(false);
        })
        .catch(() => {
          if (cancelled) return;
          setItems([]);
          setFailed(true);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, searchActive, fetch]);

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={FORM_INPUT}
      />
      <AnchoredDropdown
        open={open && (visibleItems.length > 0 || loading)}
        anchorRef={inputRef}
        onDismiss={() => setOpen(false)}
      >
        {loading && visibleItems.length === 0 && (
          <div className="px-3 py-2 text-caption text-ink-muted">กำลังค้นหา…</div>
        )}
        {visibleItems.map((it, idx) => (
          <button
            key={`${it.payload}-${idx}`}
            type="button"
            onClick={() => {
              onPick(it);
              setLastPicked(it.primary);
              setQuery(it.primary);
              setOpen(false);
              setItems([]);
            }}
            className="flex w-full flex-col gap-0.5 border-b border-border px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-brand-soft"
          >
            <span className="text-label font-semibold text-ink">{it.primary}</span>
            {it.secondary && (
              <span className="tabular-nums text-caption text-ink-muted">{it.secondary}</span>
            )}
          </button>
        ))}
      </AnchoredDropdown>
      <LookupNote typed={query} picked={lastPicked} failed={failed} />
    </>
  );
}
