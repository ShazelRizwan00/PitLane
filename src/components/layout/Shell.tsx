import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useHealth, SEASON } from '@/api/hooks';
import { apiUrl } from '@/api/http';
import { CAR_MODEL_CREDIT, useCarModel } from '@/scene/modelMode';
import { springs } from '@/motion/presets';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true },
  { to: '/live', label: 'Live timing', end: false },
  { to: '/races', label: 'Calendar', end: false },
  { to: '/results', label: 'Results', end: false },
  { to: '/drivers', label: 'Drivers', end: false },
  { to: '/teams', label: 'Teams', end: false },
  { to: '/predictions', label: 'Predictions', end: false },
];

function HealthDot() {
  const { data, isError } = useHealth();
  const state = isError ? 'offline' : data?.status === 'degraded' ? 'degraded' : 'ok';
  const color = state === 'ok' ? '#26e0c8' : state === 'degraded' ? '#ffb454' : '#ff2d1c';
  const label = state === 'ok' ? 'API online' : state === 'degraded' ? 'API degraded' : 'API offline';

  return (
    <span className="inline-flex items-center gap-2" title={`${label}${data ? ` · v${data.version}` : ''}`}>
      <span className="relative flex size-2 items-center justify-center">
        <span className="absolute inset-0 rounded-full" style={{ backgroundColor: color, opacity: 0.25 }} />
        <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
      </span>
      <span className="num hidden text-[10px] uppercase tracking-[0.2em] text-ash-dim lg:inline">{label}</span>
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
      <header className="fixed inset-x-0 top-0 z-50 border-b border-line/80 bg-ink/95">
        <div className="shell flex h-16 items-center justify-between gap-6">
          <Link to="/" className="group flex items-center gap-3" aria-label="PitLane home">
            <span className="relative inline-flex h-6 w-[3px] bg-accent" aria-hidden />
            <span className="display-sm tracking-[0.16em] text-chalk">PitLane</span>
            <span className="num hidden text-[10px] uppercase tracking-[0.24em] text-ash-dim sm:inline">
              {SEASON} season
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `relative px-3 py-2 text-[11px] uppercase tracking-[0.18em] transition-colors ${
                    isActive ? 'text-chalk' : 'text-ash hover:text-chalk'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <motion.span
                        layoutId="nav-active"
                        className="absolute inset-x-2 bottom-0 h-[2px] bg-accent"
                        transition={reduce ? { duration: 0 } : springs.snap}
                      />
                    ) : null}
                    <span className="relative z-10">{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <HealthDot />
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              className="flex size-9 items-center justify-center border border-line text-chalk md:hidden"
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
            className="fixed inset-0 z-40 bg-ink pt-16 md:hidden"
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
                    `flex items-baseline justify-between py-5 ${
                      isActive ? 'text-chalk' : 'text-ash'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="display text-[2.4rem]">{item.label}</span>
                      <span className="num text-[10px] tracking-[0.2em] text-ash-dim">
                        {isActive ? 'ACTIVE' : String(index + 1).padStart(2, '0')}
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
    <footer className="relative mt-24 border-t border-line">
      <div className="shell py-14">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="eyebrow">PitLane · {SEASON} world championship</p>
            <p className="display mt-4 text-[clamp(2.6rem,7vw,5.4rem)] leading-[0.85]">
              Data first.
              <br />
              <span className="text-ash-dim">Drama guaranteed.</span>
            </p>
            <p className="mt-6 max-w-md text-[12px] leading-relaxed text-ash">
              Timing and classifications from the free <span className="text-chalk">Jolpica</span> and{' '}
              <span className="text-chalk">OpenF1</span> APIs, normalised and cached by the PitLane API.
              Nothing on this page is fabricated. Prediction numbers are labelled — baseline
              heuristic, or the connected model's own with its caveats attached.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-12 gap-y-3 sm:grid-cols-3">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="num text-[11px] uppercase tracking-[0.18em] text-ash transition-colors hover:text-chalk"
              >
                {item.label}
              </Link>
            ))}
            <a
              href={apiUrl('/health')}
              className="num text-[11px] uppercase tracking-[0.18em] text-ash transition-colors hover:text-chalk"
            >
              API health
            </a>
            <a
              href={apiUrl('/model/schema')}
              className="num text-[11px] uppercase tracking-[0.18em] text-ash transition-colors hover:text-chalk"
            >
              Model schema
            </a>
          </div>
        </div>

        <div className="hairline mt-12 flex flex-col gap-3 pt-6">
          {carMode === 'glb' ? (
            <p className="num text-[10px] uppercase leading-relaxed tracking-[0.18em] text-ash-dim">
              3D car model{' '}
              <a
                href={CAR_MODEL_CREDIT.source}
                target="_blank"
                rel="noreferrer noopener"
                className="text-ash underline decoration-line-bright underline-offset-2 transition-colors hover:text-chalk"
              >
                “{CAR_MODEL_CREDIT.title}” by {CAR_MODEL_CREDIT.author}
              </a>{' '}
              ·{' '}
              <a
                href={CAR_MODEL_CREDIT.licenseUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="text-ash underline decoration-line-bright underline-offset-2 transition-colors hover:text-chalk"
              >
                {CAR_MODEL_CREDIT.license}
              </a>{' '}
              · modified: meshes joined, quantized, tangents stripped, textures re-encoded to WebP
            </p>
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="num text-[10px] uppercase tracking-[0.22em] text-ash-dim">
              PitLane is an unofficial fan project · not affiliated with Formula 1
            </span>
            <span className="num text-[10px] uppercase tracking-[0.22em] text-ash-dim">
              Built with React · Motion · Three.js
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
