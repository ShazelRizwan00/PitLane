import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  color?: string;
  badge?: string;
}

/**
 * Custom dark motorsport popover menu replacing native HTML <select> controls.
 * Supports team color pips, optional search filtering, and keyboard navigation.
 */
export function SelectMenu({
  value,
  options,
  onChange,
  placeholder = 'Select…',
  searchable = false,
  ariaLabel,
  className = '',
}: {
  value: string;
  options: SelectOption[];
  onChange: (nextValue: string) => void;
  placeholder?: string;
  searchable?: boolean;
  ariaLabel: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const selected = options.find((opt) => opt.value === value) ?? null;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((opt) =>
      `${opt.label} ${opt.sublabel ?? ''} ${opt.badge ?? ''}`.toLowerCase().includes(term)
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const idx = filtered.findIndex((opt) => opt.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    if (searchable) {
      window.setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open, searchable, value, filtered]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!open) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filtered[activeIndex];
      if (target) {
        onChange(target.value);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`} onKeyDown={handleKeyDown}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[38px] w-full items-center justify-between gap-2.5 rounded-[4px] border border-line bg-ink-raised px-3 py-1.5 text-left text-[12.5px] text-chalk transition-colors hover:border-line-bright focus-visible:border-gold"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {selected?.color ? (
            <span
              className="inline-block h-3.5 w-[3px] shrink-0 rounded-full"
              style={{ backgroundColor: selected.color }}
              aria-hidden
            />
          ) : null}
          <span className="truncate font-medium">
            {selected ? selected.label : <span className="text-ash-dim">{placeholder}</span>}
          </span>
          {selected?.badge ? (
            <span className="num shrink-0 rounded-[2px] border border-line px-1.5 py-0.5 text-[10px] text-ash-dim">
              {selected.badge}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className={`size-3.5 shrink-0 text-ash-dim transition-transform duration-200 ${open ? 'rotate-180 text-chalk' : ''}`}
        />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            role="listbox"
            aria-label={ariaLabel}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="surface-console absolute left-0 right-0 top-[calc(100%+6px)] z-50 min-w-[240px] overflow-hidden shadow-2xl"
          >
            {searchable ? (
              <div className="flex items-center gap-2 border-b border-line px-3 py-2">
                <Search className="size-3.5 shrink-0 text-ash-dim" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  placeholder="Filter…"
                  className="w-full bg-transparent text-[12px] text-chalk outline-none placeholder:text-ash-dim"
                />
              </div>
            ) : null}

            <div className="max-h-[260px] overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <p className="px-3 py-4 text-center text-[12px] text-ash-dim">No matching options</p>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                        isHighlighted ? 'bg-white/[0.06] text-chalk' : 'text-ash hover:text-chalk'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {opt.color ? (
                          <span
                            className="inline-block h-4 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: opt.color }}
                            aria-hidden
                          />
                        ) : null}
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-medium text-chalk">{opt.label}</p>
                          {opt.sublabel ? (
                            <p className="truncate text-[11px] text-ash-dim">{opt.sublabel}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {opt.badge ? (
                          <span className="num text-[10px] text-ash-dim">{opt.badge}</span>
                        ) : null}
                        {isSelected ? <Check className="size-3.5 text-accent" /> : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
