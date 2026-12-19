import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useHealth, SEASON } from '@/api/hooks';
import { apiUrl } from '@/api/http';
import { openCommandPalette } from '@/components/ui/CommandPalette';
import { CAR_MODEL_CREDIT, useCarModel } from '@/scene/modelMode';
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

export function Nav() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const reduce = useReducedMotion();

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
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

export function Footer() {
  const carMode = useCarModel().mode;

  return (
    <footer className="relative mt-24 border-t border-line bg-ink-raised/50">
      <div className="shell py-14">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="eyebrow text-gold">PitLane AI {SEASON}</p>
            <p className="display mt-3 text-[clamp(2.2rem,5vw,4rem)] leading-[0.94] text-chalk">
              Intelligence first.
              <br />
              <span className="text-accent">Speed verified.</span>
            </p>
            <p className="mt-5 max-w-md text-[13px] leading-relaxed text-ash">
              Classifications and telemetry sourced from Jolpica and OpenF1, normalised and cached by the PitLane API.
              Forecasts run through the PitLane inference gateway with schema validation and snapshot history.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-12 gap-y-3 sm:grid-cols-3">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="text-[13px] font-medium text-ash transition-colors hover:text-chalk"
              >
                {item.label}
              </Link>
            ))}
            <a
              href={apiUrl('/health')}
              className="text-[13px] font-medium text-ash transition-colors hover:text-chalk"
            >
              API health
            </a>
            <a
              href={apiUrl('/model/schema')}
              className="text-[13px] font-medium text-ash transition-colors hover:text-chalk"
            >
              Model schema
            </a>
          </div>
        </div>

        <div className="hairline mt-12 flex flex-col gap-2 pt-6">
          {carMode === 'glb' ? (
            <p className="text-[11.5px] text-ash-dim">
              3D chassis: {CAR_MODEL_CREDIT.title} ({CAR_MODEL_CREDIT.license})
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[11.5px] text-ash-dim">
              PitLane AI is an unofficial fan project and is not affiliated with Formula 1.
            </span>
            <span className="num text-[11px] text-ash-dim">React / Motion / Three.js</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
