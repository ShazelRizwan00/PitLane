import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Calendar, Cpu, Flag, Gauge, Radio, Search, Trophy, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCalendar, useConstructorStandings, useDriverStandings } from '@/api/hooks';
import { formatPoints } from '@/lib/format';

interface PaletteItem {
  id: string;
  group: 'Pages' | 'Drivers' | 'Constructors' | 'Grands Prix';
  title: string;
  subtitle: string;
  meta?: string;
  color?: string;
  to: string;
  icon: typeof Search;
}

export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent('pitlane:open-palette'));
}

export function CommandPalette() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const drivers = useDriverStandings();
  const constructors = useConstructorStandings();
  const calendar = useCalendar();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (
        event.key === '/' &&
        !open &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        setOpen(true);
        return;
      }
      if (event.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pitlane:open-palette', onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pitlane:open-palette', onCustomOpen);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 25);
    }
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const pages: PaletteItem[] = [
      { id: 'page-home', group: 'Pages', title: 'Overview', subtitle: '2026 RB22 showcase & championship', to: '/', icon: Gauge },
      { id: 'page-predictions', group: 'Pages', title: 'AI Predictions', subtitle: 'Race forecast & probability matrix', to: '/predictions', icon: Cpu },
      { id: 'page-live', group: 'Pages', title: 'Live Timing', subtitle: 'OpenF1 telemetry & cockpit deck', to: '/live', icon: Radio },
      { id: 'page-races', group: 'Pages', title: 'Calendar', subtitle: '2026 World Championship schedule', to: '/races', icon: Calendar },
      { id: 'page-results', group: 'Pages', title: 'Results', subtitle: 'Classified Grand Prix results', to: '/results', icon: Flag },
      { id: 'page-drivers', group: 'Pages', title: 'Drivers', subtitle: 'Standings & head-to-head comparator', to: '/drivers', icon: Users },
      { id: 'page-teams', group: 'Pages', title: 'Teams', subtitle: 'Constructor pit-garage & shares', to: '/teams', icon: Trophy },
    ];

    const driverItems: PaletteItem[] = (drivers.data?.standings ?? []).map((s) => ({
      id: `drv-${s.driver.id}`,
      group: 'Drivers',
      title: s.driver.fullName,
      subtitle: `${s.constructor.shortName} · #${s.driver.number ?? s.driver.code}`,
      meta: `P${s.position} · ${formatPoints(s.points)} pts`,
      color: s.constructor.color,
      to: `/drivers?compare=${encodeURIComponent(s.driver.id)}`,
      icon: Users,
    }));

    const teamItems: PaletteItem[] = (constructors.data?.standings ?? []).map((c) => ({
      id: `team-${c.constructor.id}`,
      group: 'Constructors',
      title: c.constructor.name,
      subtitle: c.constructor.nationality,
      meta: `P${c.position} · ${formatPoints(c.points)} pts`,
      color: c.constructor.color,
      to: `/teams?team=${encodeURIComponent(c.constructor.id)}`,
      icon: Trophy,
    }));

    const raceItems: PaletteItem[] = (calendar.data?.rounds ?? []).map((r) => ({
      id: `race-${r.round}`,
      group: 'Grands Prix',
      title: r.name,
      subtitle: `${r.circuit.locality}, ${r.circuit.country}`,
      meta: `R${String(r.round).padStart(2, '0')}`,
      to: r.hasResults ? `/results?round=${r.round}` : `/predictions?round=${r.round}`,
      icon: Calendar,
    }));

    return [...pages, ...driverItems, ...teamItems, ...raceItems];
  }, [drivers.data, constructors.data, calendar.data]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return allItems.slice(0, 11);
    return allItems
      .filter((item) =>
        `${item.title} ${item.subtitle} ${item.meta ?? ''} ${item.group}`.toLowerCase().includes(term)
      )
      .slice(0, 14);
  }, [allItems, query]);

  const runSelection = (item: PaletteItem | undefined) => {
    if (!item) return;
    setOpen(false);
    navigate(item.to);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((prev) => Math.min(results.length - 1, prev + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((prev) => Math.max(0, prev - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runSelection(results[selectedIndex]);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[90] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.16 }}
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Pit-wall quick navigation"
        >
          <motion.div
            className="surface-console w-full max-w-xl overflow-hidden"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
          >
            <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
              <Search className="size-4 shrink-0 text-accent" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                placeholder="Jump to driver, team, circuit, or page…"
                className="w-full bg-transparent text-[14px] text-chalk outline-none placeholder:text-ash-dim"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-[3px] border border-line p-1 text-ash-dim transition-colors hover:text-chalk"
                aria-label="Close quick jump"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-2">
              {results.length === 0 ? (
                <p className="px-4 py-8 text-center text-[13px] text-ash-dim">
                  No matching drivers, teams, or rounds.
                </p>
              ) : (
                results.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => runSelection(item)}
                      className={`flex w-full items-center justify-between gap-3 rounded-[4px] px-3 py-2.5 text-left transition-colors ${
                        active ? 'bg-white/[0.07]' : ''
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {item.color ? (
                          <span
                            className="inline-block h-5 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                            aria-hidden
                          />
                        ) : (
                          <Icon className={`size-4 shrink-0 ${active ? 'text-accent' : 'text-ash-dim'}`} />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-chalk">{item.title}</p>
                          <p className="truncate text-[11.5px] text-ash-dim">{item.subtitle}</p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        {item.meta ? (
                          <span className="num text-[11px] text-ash">{item.meta}</span>
                        ) : null}
                        <span className="num rounded-[2px] border border-line px-1.5 py-0.5 text-[9.5px] text-ash-dim">
                          {item.group}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-line bg-ink/70 px-4 py-2 text-[11px] text-ash-dim">
              <span>Arrow keys to navigate, Enter to jump</span>
              <span className="num">ESC to close</span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
