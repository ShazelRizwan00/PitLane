import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DriverStanding } from '@shared/schemas';
import { formatPoints } from '@/lib/format';

interface ChampionSceneProps {
  standings: DriverStanding[];
  racesCompleted: number;
  racesScheduled: number;
  titleMargin: number;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}

export function ChampionScene({
  standings,
  racesCompleted,
  racesScheduled,
  titleMargin,
  loading,
  error,
  onRetry,
}: ChampionSceneProps) {
  const reduce = useReducedMotion();
  const leader = standings[0];
  const runnerUp = standings[1];
  const maxPoints = leader?.points ?? 1;
  const computedMargin = leader && runnerUp ? leader.points - runnerUp.points : titleMargin;

  return (
    <section
      id="champion"
      aria-label="2026 Formula 1 World Champion"
      className="relative overflow-hidden border-t border-line/70 bg-ink"
    >
      {/* Directional team-tinted Yas Marina floodlight wash for the champion */}
      {leader ? (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `radial-gradient(60% 48% at 78% 12%, ${leader.constructor.color}14, transparent 70%)`,
          }}
          aria-hidden
        />
      ) : null}

      <div className="shell relative z-10 py-28 sm:py-36">
        {loading && standings.length === 0 ? (
          <div className="space-y-6">
            <div className="h-4 w-56 animate-pulse bg-line" />
            <div className="h-28 w-full max-w-4xl animate-pulse bg-line/60" />
          </div>
        ) : error && standings.length === 0 ? (
          <div className="border-y border-line py-10">
            <p className="text-[15px] text-chalk">Standings unavailable</p>
            <p className="mt-1 text-[13.5px] text-ash">The API could not reach the championship standings service.</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 rounded-[3px] border border-line-bright px-3.5 py-1.5 text-[12px] font-medium text-chalk hover:border-chalk/50"
            >
              Retry standings
            </button>
          </div>
        ) : leader ? (
          <>
            {/* Quiet documentary title caption */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span
                  className="h-[2px] w-8"
                  style={{ backgroundColor: leader.constructor.color }}
                  aria-hidden
                />
                <span className="text-[13px] text-ash">
                  2026 Formula 1 World Champion · {leader.constructor.name}
                </span>
              </div>
              <span className="num text-[12px] text-ash-dim">
                {leader.driver.number !== null ? `#${leader.driver.number} · ` : ''}
                {racesCompleted} of {racesScheduled || '—'} rounds classified
              </span>
            </div>

            {/* Monumental near full-screen-width surname */}
            <motion.h2
              initial={reduce ? false : { clipPath: 'inset(0 100% 0 0)' }}
              whileInView={reduce ? undefined : { clipPath: 'inset(0 0% 0 0)' }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
              className="display-monument mt-6 select-none text-[clamp(3.2rem,14.2vw,13.6rem)] text-chalk"
            >
              {leader.driver.familyName}
            </motion.h2>

            <p className="mt-4 text-[15px] text-ash">{leader.driver.fullName}</p>

            {/* 4-Figure Championship Hairline Band (no boxed cards) */}
            <div className="mt-14 grid grid-cols-2 gap-y-8 border-y border-line py-8 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-line">
              <div className="pr-6">
                <p className="num text-[clamp(2.4rem,4.6vw,3.9rem)] font-medium leading-none text-chalk">
                  {formatPoints(leader.points)}
                </p>
                <p className="mt-2.5 text-[12.5px] text-ash">Points</p>
              </div>
              <div className="sm:pl-8 sm:pr-6">
                <p className="num text-[clamp(2.4rem,4.6vw,3.9rem)] font-medium leading-none text-chalk">
                  {leader.wins}
                </p>
                <p className="mt-2.5 text-[12.5px] text-ash">Wins</p>
              </div>
              <div className="pr-6 sm:pl-8">
                <p className="num text-[clamp(2.4rem,4.6vw,3.9rem)] font-medium leading-none text-chalk">
                  {leader.podiums}
                </p>
                <p className="mt-2.5 text-[12.5px] text-ash">Podiums</p>
              </div>
              <div className="sm:pl-8">
                <p
                  className="num text-[clamp(2.4rem,4.6vw,3.9rem)] font-medium leading-none"
                  style={{ color: leader.constructor.color }}
                >
                  +{formatPoints(computedMargin)}
                </p>
                <p className="mt-2.5 text-[12.5px] text-ash">Margin over {runnerUp?.driver.familyName ?? 'P2'}</p>
              </div>
            </div>

            {/* Tight Timing Tower (P2–P10) */}
            <div className="mt-16">
              <div className="flex items-baseline justify-between gap-4 pb-4">
                <h3 className="text-[14px] font-medium text-chalk">Drivers&apos; standings tower</h3>
                <Link
                  to="/drivers"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ash transition-colors hover:text-chalk"
                >
                  Full standings
                  <ArrowUpRight className="size-3.5" />
                </Link>
              </div>

              <div className="divide-y divide-line/70 border-y border-line">
                {standings.slice(1, 10).map((standing) => {
                  const ratio = Math.max(0.02, standing.points / maxPoints);
                  return (
                    <Link
                      key={standing.driver.id}
                      to={`/drivers?compare=${encodeURIComponent(standing.driver.id)}`}
                      className="data-row relative grid grid-cols-[2rem_1fr_3.5rem] items-center gap-x-3 overflow-hidden px-2 py-3 sm:grid-cols-[2.4rem_minmax(0,1fr)_8rem_4.8rem_4.5rem_3.8rem]"
                    >
                      <span
                        className="pointer-events-none absolute inset-y-0 left-0 opacity-[0.045]"
                        style={{
                          width: `${ratio * 100}%`,
                          backgroundColor: standing.constructor.color,
                        }}
                        aria-hidden
                      />
                      <span className="num relative text-[12px] text-ash-dim">
                        {String(standing.position).padStart(2, '0')}
                      </span>
                      <div className="relative flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-4 w-[2.5px] shrink-0"
                          style={{ backgroundColor: standing.constructor.color }}
                          aria-hidden
                        />
                        <span className="truncate text-[14px] font-medium text-chalk">
                          {standing.driver.fullName}
                        </span>
                      </div>
                      <span className="relative hidden truncate text-[12.5px] text-ash sm:inline">
                        {standing.constructor.shortName}
                      </span>
                      <span className="num relative hidden text-right text-[12px] text-ash-dim sm:inline">
                        {standing.wins > 0 ? `${standing.wins} ${standing.wins === 1 ? 'win' : 'wins'}` : '—'}
                      </span>
                      <span className="num relative hidden text-right text-[12px] text-ash sm:inline">
                        -{formatPoints(maxPoints - standing.points)}
                      </span>
                      <span className="num relative text-right text-[13.5px] font-medium text-chalk">
                        {formatPoints(standing.points)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
