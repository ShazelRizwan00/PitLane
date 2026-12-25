import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useHealth, SEASON } from '@/api/hooks';
import { apiUrl } from '@/api/http';
import { openCommandPalette } from '@/components/ui/CommandPalette';
import { CAR_MODEL_CREDIT, useCarModel } from '@/scene/modelMode';
import {
  QUALITY_LABELS,
  QUALITY_PREFERENCES,
  useQualityPreference,
  type QualityPreference,
} from '@/scene/quality';
import { springs } from '@/motion/presets';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true },
  { to: '/predictions', label: 'AI Predictions', end: false },
  { to: '/live', label: 'Live Timing', end: false },
  { to: '/races', label: 'Calendar', end: false },
  { to: '/results', label: 'Results', end: false },
  { to: '/drivers', label: 'Drivers', end: false },
  { to: '/teams', label: 'Teams', end: false },
];

function HealthDot() {
  const { data, isError } = useHealth();
  const state = isError ? 'offline' : data?.status === 'degraded' ? 'degraded' : 'ok';
  const color = state === 'ok' ? '#29b6ff' : state === 'degraded' ? '#ffd000' : '#ff1e32';
  const label = state === 'ok' ? 'Online' : state === 'degraded' ? 'Degraded' : 'Offline';

  return (
    <span className="inline-flex items-center gap-2" title={`API ${label}${data ? ` v${data.version}` : ''}`}>
      <span className="relative flex size-2 items-center justify-center">
        <span
          className="absolute inset-0 animate-ping rounded-full"
          style={{ backgroundColor: color, opacity: 0.35 }}
        />
        <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
      </span>
      <span className="num hidden text-[11px] text-ash-dim lg:inline">{label}</span>
    </span>
  );
}

const QUALITY_DOT_COLOR: Record<QualityPreference, string> = {
  auto: '#ff1e32',
  cinematic: '#ffd000',
  standard: '#29b6ff',
  reduced: '#8a95aa',
};

function QualityControl() {
  const { preference, setPreference } = useQualityPreference();
  const [open, setOpen] = useState(false);
  const [activeTier, setActiveTier] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    setActiveTier(typeof window === 'undefined' ? null : (window.__PITLANE_QUALITY__ ?? null));

    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = QUALITY_LABELS[preference];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="quality-menu-button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Graphics quality: ${current.label}`}
        className="inline-flex items-center gap-1.5 rounded-[4px] border border-line bg-ink-raised px-2.5 py-1.5 text-[12px] text-ash transition-colors hover:border-line-bright hover:text-chalk"
      >
        <SlidersHorizontal className="size-3.5 text-ash-dim" />
        <span
          className="size-1.5 rounded-full"
          style={{
            backgroundColor: QUALITY_DOT_COLOR[preference],
            boxShadow: preference === 'auto' ? undefined : `0 0 6px ${QUALITY_DOT_COLOR[preference]}88`,
          }}
        />
        <span className="hidden sm:inline">{current.short}</span>
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            key="quality-menu"
            role="menu"
            data-testid="quality-menu"
            aria-label="Graphics quality"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="surface-console absolute right-0 top-full z-50 mt-2 w-64 p-1.5 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-line/80 px-2.5 pb-1.5 pt-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ash-dim">
                Graphics Quality
              </span>
              {activeTier ? (
                <span className="num rounded-[2px] border border-line bg-ink px-1.5 py-0.5 text-[9.5px] text-ash">
                  Active: {activeTier}
                </span>
              ) : null}
            </div>

            <div className="mt-1 space-y-0.5">
              {QUALITY_PREFERENCES.map((pref) => {
                const meta = QUALITY_LABELS[pref];
                const selected = preference === pref;
                return (
                  <button
                    key={pref}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    data-testid={`quality-opt-${pref}`}
                    onClick={() => {
                      setPreference(pref);
                      setOpen(false);
                    }}
                    className={`flex w-full items-start justify-between gap-2 rounded-[3px] px-2.5 py-2 text-left transition-colors ${
                      selected
                        ? 'bg-accent/14 text-chalk'
                        : 'text-ash hover:bg-ink-raised hover:text-chalk'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-[12px] font-medium">
                        <span
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: QUALITY_DOT_COLOR[pref] }}
                        />
                        {meta.label}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-snug text-ash-dim">
                        {meta.detail}
                      </span>
                    </span>
                    {selected ? <Check className="mt-0.5 size-3.5 shrink-0 text-accent" /> : null}
                  </button>
                );
              })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function Nav() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const reduce = useReducedMotion();
  const { preference, setPreference } = useQualityPreference();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-3 z-50 px-3 sm:px-6">
        <div className="surface-console pointer-events-auto mx-auto flex h-14 max-w-[1460px] items-center justify-between gap-4 px-4 sm:px-5">
          <Link to="/" className="group flex items-center gap-2.5" aria-label="PitLane home">
            <span className="relative inline-flex h-4 items-center gap-[2.5px]" aria-hidden>
              <span className="h-full w-[2.5px] rounded-full bg-accent transition-transform duration-300 group-hover:scale-y-110" />
              <span className="h-3 w-[2px] rounded-full bg-gold" />
            </span>
            <span className="font-display text-[17px] font-bold tracking-[-0.02em] text-chalk">PitLane</span>
            <span className="num hidden rounded-[3px] border border-line bg-ink-raised px-1.5 py-0.5 text-[10px] font-medium text-ash sm:inline">
              {SEASON}
            </span>
          </Link>

          <nav className="hidden items-center gap-0.5 md:flex" aria-label="Primary">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `relative rounded-[3px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                    isActive ? 'text-chalk' : 'text-ash hover:text-chalk'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <motion.span
                        layoutId="nav-active"
                        className="absolute inset-0 rounded-[3px] border border-accent/40 bg-accent/14"
                        transition={reduce ? { duration: 0 } : springs.kinetic}
                      />
                    ) : null}
                    <span className="relative z-10">{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openCommandPalette}
              className="inline-flex items-center gap-2 rounded-[4px] border border-line bg-ink-raised px-2.5 py-1.5 text-[12px] text-ash transition-colors hover:border-line-bright hover:text-chalk"
              aria-label="Open quick jump search"
            >
              <Search className="size-3.5 text-ash-dim" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="num hidden rounded-[2px] border border-line bg-ink px-1.5 py-0.5 text-[10px] text-ash-dim lg:inline">
                Ctrl K
              </kbd>
            </button>

            <QualityControl />

            <HealthDot />

            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              className="flex size-9 items-center justify-center rounded-[4px] border border-line text-chalk md:hidden"
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
            >
              <span className="relative block h-3 w-4">
                <span
                  className="absolute left-0 top-0 h-[1.5px] w-full bg-current transition-transform"
                  style={{ transform: open ? 'translateY(5px) rotate(45deg)' : undefined }}
                />
                <span className="absolute left-0 top-[5px] h-[1.5px] w-full bg-current" style={{ opacity: open ? 0 : 1 }} />
                <span
                  className="absolute left-0 top-[10px] h-[1.5px] w-full bg-current transition-transform"
                  style={{ transform: open ? 'translateY(-5px) rotate(-45deg)' : undefined }}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {open ? (
          <motion.div
            key="mobile-nav"
            className="fixed inset-0 z-40 bg-ink pt-20 md:hidden"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
          >
            <nav className="shell flex flex-col divide-y divide-line" aria-label="Mobile">
              {NAV_ITEMS.map((item, index) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-baseline justify-between py-4.5 ${isActive ? 'text-accent' : 'text-ash'}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="display text-[1.9rem]">{item.label}</span>
                      <span className="num text-[11px] text-ash-dim">
                        {isActive ? 'Active' : String(index + 1).padStart(2, '0')}
                      </span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>

            <div className="shell mt-8">
              <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-ash-dim">
                Graphics Quality
              </p>
              <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                {QUALITY_PREFERENCES.map((pref) => {
                  const selected = preference === pref;
                  return (
                    <button
                      key={pref}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPreference(pref)}
                      className={`rounded-[4px] border px-2 py-2 text-[12px] font-medium transition-colors ${
                        selected
                          ? 'border-accent/60 bg-accent/18 text-chalk'
                          : 'border-line bg-ink-raised text-ash hover:text-chalk'
                      }`}
                    >
                      {QUALITY_LABELS[pref].short}
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

export function Footer() {
  const carMode = useCarModel().mode;

  return (
    <footer className="relative border-t border-line bg-ink">
      <div className="shell py-24 sm:py-28">
        {/* Closing Credits Title Card */}
        <div className="text-center">
          <p className="num text-[11.5px] tracking-[0.22em] text-ash-dim">
            PITLANE AI · {SEASON}
          </p>
          <p className="display-monument mt-3 text-[clamp(2.4rem,6.5vw,5.2rem)] text-chalk">
            The Final Cut
          </p>
        </div>

        {/* 3-Column Credits Roll */}
        <div className="mx-auto mt-16 grid max-w-4xl gap-12 border-y border-line py-12 text-center sm:grid-cols-3 sm:text-left">
          <div>
            <p className="text-[11.5px] font-medium uppercase tracking-[0.14em] text-ash-dim">
              Navigation
            </p>
            <ul className="mt-4 space-y-2">
              {NAV_ITEMS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-[13.5px] text-ash transition-colors hover:text-chalk"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-[11.5px] font-medium uppercase tracking-[0.14em] text-ash-dim">
              Data &amp; telemetry
            </p>
            <ul className="mt-4 space-y-2 text-[13.5px] text-ash">
              <li>Jolpica / Ergast F1 API</li>
              <li>OpenF1 Live Telemetry</li>
              <li>PitLane Inference Gateway</li>
              <li>
                <a href={apiUrl('/health')} className="transition-colors hover:text-chalk">
                  API health
                </a>
              </li>
              <li>
                <a href={apiUrl('/model/schema')} className="transition-colors hover:text-chalk">
                  Model schema
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-[11.5px] font-medium uppercase tracking-[0.14em] text-ash-dim">
              Craft &amp; assets
            </p>
            <ul className="mt-4 space-y-2 text-[13.5px] text-ash">
              <li>React · Motion · Three.js</li>
              <li>Archivo · Instrument Sans</li>
              <li>JetBrains Mono</li>
              {carMode === 'glb' ? (
                <li className="pt-1 text-[12.5px] text-ash-dim">
                  {CAR_MODEL_CREDIT.title}
                </li>
              ) : null}
            </ul>
          </div>
        </div>

        {/* Clear, readable disclaimer */}
        <div className="mx-auto mt-10 flex max-w-4xl flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
          <p className="text-[12.5px] text-ash">
            PitLane AI is an unofficial fan project and is not affiliated with Formula 1, the FIA, or any competing team.
          </p>
          <span className="num text-[11.5px] text-ash-dim">End of broadcast</span>
        </div>
      </div>
    </footer>
  );
}
