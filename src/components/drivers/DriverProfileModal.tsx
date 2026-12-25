import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { DriverStanding, SeasonRoundResults } from '@shared/schemas';
import { formatPoints } from '@/lib/format';
import { getDriverRaceLog } from './driversUtils';
import { SharedSparkline } from './SharedSparkline';

/**
 * Shared-element expanded Driver Profile modal.
 * Opens fluidly from either a Driver Grid card (layoutId) or a Full Standings row.
 */
export function DriverProfileModal({
  standing,
  maxPoints,
  seasonResults,
  onClose,
}: {
  standing: DriverStanding | null;
  maxPoints: number;
  seasonResults: SeasonRoundResults[] | undefined;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!standing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [standing, onClose]);

  const raceLog = useMemo(
    () => (standing ? getDriverRaceLog(standing.driver.id, seasonResults) : []),
    [standing, seasonResults]
  );

  return (
    <AnimatePresence>
      {standing ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="driver-profile-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#04060E]/82 backdrop-blur-md"
          />

          <motion.div
            layoutId={reduce ? undefined : `driver-card-${standing.driver.id}`}
            initial={reduce ? { opacity: 0 } : undefined}
            animate={reduce ? { opacity: 1 } : undefined}
            exit={reduce ? { opacity: 0 } : undefined}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className="relative z-10 flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden border border-white/15 border-t-2 bg-[#070c18] text-chalk"
            style={{ borderTopColor: standing.constructor.color }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-white/10 p-6">
              <div>
                <p className="num text-[10.5px] uppercase tracking-[0.2em] text-ash-dim">
                  P{String(standing.position).padStart(2, '0')} · {standing.constructor.name} ·{' '}
                  {standing.driver.nationality}
                </p>
                <div className="mt-1 flex items-baseline gap-3">
                  <h2
                    id="driver-profile-title"
                    className="font-display text-[clamp(1.8rem,4vw,2.8rem)] font-extrabold uppercase leading-none text-chalk"
                    style={{ fontStretch: '72%' }}
                  >
                    {standing.driver.fullName}
                  </h2>
                  <span
                    className="num font-display text-[1.6rem] font-extrabold"
                    style={{ color: standing.constructor.color }}
                  >
                    #{standing.driver.number ?? standing.position}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close driver profile"
                className="flex size-9 shrink-0 items-center justify-center rounded-[3px] border border-white/15 text-ash transition-colors hover:border-chalk hover:text-chalk"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              {/* Season Stats */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">Points</p>
                  <p className="num text-2xl font-bold text-chalk">{formatPoints(standing.points)}</p>
                </div>
                <div>
                  <p className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">Wins</p>
                  <p className="num text-2xl font-bold text-chalk">{standing.wins}</p>
                </div>
                <div>
                  <p className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">Podiums</p>
                  <p className="num text-2xl font-bold text-chalk">{standing.podiums}</p>
                </div>
                <div>
                  <p className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">Gap</p>
                  <p className="num text-2xl font-bold text-ash">
                    {standing.position === 1
                      ? 'Leader'
                      : `−${formatPoints(maxPoints - standing.points)}`}
                  </p>
                </div>
              </div>

              {/* Shared-scale Points Trajectory */}
              <div className="border-y border-white/10 py-4">
                <p className="num mb-2 text-[10px] uppercase tracking-[0.18em] text-ash-dim">
                  Points progression (shared scale 0 → {formatPoints(maxPoints)} pts)
                </p>
                <SharedSparkline
                  values={standing.pointsHistory}
                  maxPoints={maxPoints}
                  color={standing.constructor.color}
                  width={620}
                  height={90}
                />
              </div>

              {/* Race-by-Race Results */}
              <div>
                <p className="num mb-3 text-[10px] uppercase tracking-[0.18em] text-ash-dim">
                  Season race results ({raceLog.length})
                </p>
                {raceLog.length === 0 ? (
                  <p className="text-[13px] text-ash-dim">No race results loaded yet.</p>
                ) : (
                  <div className="divide-y divide-white/[0.06] border-y border-white/10">
                    {raceLog.map((entry) => (
                      <Link
                        key={entry.round}
                        to={`/results?round=${entry.round}`}
                        className="num flex items-center justify-between gap-3 py-2 text-[12px] transition-colors hover:bg-white/[0.04] px-2"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-8 text-ash-dim">R{String(entry.round).padStart(2, '0')}</span>
                          <span className="text-chalk">{entry.raceName}</span>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="hidden text-ash-dim sm:inline">
                            G{entry.grid > 0 ? entry.grid : 'PL'} → P{entry.position}
                          </span>
                          <span className="w-10 text-right font-semibold text-chalk">
                            +{formatPoints(entry.points)}
                          </span>
                          <ArrowUpRight className="size-3.5 text-ash-dim" />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
