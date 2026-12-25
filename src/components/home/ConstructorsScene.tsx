import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ConstructorStanding } from '@shared/schemas';
import { formatPoints } from '@/lib/format';

interface ConstructorsSceneProps {
  standings: ConstructorStanding[];
  titleMargin: number;
  loading: boolean;
}

export function ConstructorsScene({ standings, titleMargin, loading }: ConstructorsSceneProps) {
  const reduce = useReducedMotion();
  const leader = standings[0];
  const maxPoints = leader?.points ?? 1;

  return (
    <section
      id="constructors"
      aria-label="Constructors' Championship"
      className="relative border-t border-line/70 bg-ink"
    >
      <div className="shell py-28 sm:py-32">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
          <div>
            <p className="text-[13px] text-ash">
              Constructors&apos; Championship
              {leader ? ` · ${leader.constructor.name} by ${formatPoints(titleMargin)} points` : ''}
            </p>
            <h2 className="display-cut mt-2.5 text-[clamp(2.2rem,5vw,4.4rem)] text-chalk">
              The teams
            </h2>
          </div>

          <Link
            to="/teams"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ash transition-colors hover:text-chalk"
          >
            Team profiles
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>

        {loading && standings.length === 0 ? (
          <div className="mt-8 divide-y divide-line/60 border-y border-line">
            {Array.from({ length: 11 }).map((_, idx) => (
              <div key={idx} className="h-[48px] animate-pulse bg-white/[0.015]" />
            ))}
          </div>
        ) : (
          <div className="mt-6 divide-y divide-line/70 border-b border-line">
            {standings.map((standing, idx) => {
              const ratio = maxPoints > 0 ? Math.max(0.008, standing.points / maxPoints) : 0;
              const gap = maxPoints - standing.points;
              return (
                <Link
                  key={standing.constructor.id}
                  to={`/teams?team=${encodeURIComponent(standing.constructor.id)}`}
                  className="data-row block px-2 py-3.5 sm:grid sm:grid-cols-[2.4rem_11rem_1fr_4.8rem_4.5rem_4.2rem] sm:items-center sm:gap-x-4"
                >
                  <div className="grid grid-cols-[1.9rem_1fr_3.4rem] items-center gap-x-3 sm:contents">
                    <span className="num text-[12px] text-ash-dim">
                      {String(standing.position).padStart(2, '0')}
                    </span>

                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-3.5 w-[2.5px] shrink-0"
                        style={{ backgroundColor: standing.constructor.color }}
                        aria-hidden
                      />
                      <span className="truncate text-[14px] font-medium text-chalk">
                        {standing.constructor.shortName}
                      </span>
                    </div>

                    {/* Desktop full-width proportional bar */}
                    <div className="hidden h-[6px] w-full bg-ink-raised sm:block" aria-hidden>
                      <motion.div
                        className="h-full origin-left"
                        style={{ backgroundColor: standing.constructor.color }}
                        initial={reduce ? false : { scaleX: 0 }}
                        whileInView={reduce ? undefined : { scaleX: ratio }}
                        viewport={{ once: true, amount: 0.1 }}
                        transition={{ duration: 0.72, delay: idx * 0.03, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>

                    <span className="num hidden text-right text-[12px] text-ash-dim sm:inline">
                      {standing.wins > 0 ? `${standing.wins} ${standing.wins === 1 ? 'win' : 'wins'}` : '—'}
                    </span>

                    <span className="num hidden text-right text-[12px] text-ash sm:inline">
                      {gap === 0 ? 'Lead' : `-${formatPoints(gap)}`}
                    </span>

                    <span className="num text-right text-[13.5px] font-medium text-chalk">
                      {formatPoints(standing.points)}
                    </span>
                  </div>

                  {/* Mobile proportional bar underneath the row */}
                  <div className="mt-2 h-[4px] w-full bg-ink-raised pl-0 sm:hidden" aria-hidden>
                    <motion.div
                      className="h-full origin-left"
                      style={{ backgroundColor: standing.constructor.color }}
                      initial={reduce ? false : { scaleX: 0 }}
                      whileInView={reduce ? undefined : { scaleX: ratio }}
                      viewport={{ once: true, amount: 0.1 }}
                      transition={{ duration: 0.72, delay: idx * 0.03, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
