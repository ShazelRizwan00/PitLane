import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { LiveSession, Race, RaceResult } from '@shared/schemas';
import { formatPoints, relativeTime } from '@/lib/format';

interface LastRaceSceneProps {
  race: Race | undefined;
  roundNumber: number | null;
  raceName: string;
  results: RaceResult[];
  sessions: LiveSession[];
  sessionsLoading: boolean;
}

function PodiumStep({
  result,
  orderClass,
  stageHeight,
  delay,
}: {
  result: RaceResult;
  orderClass: string;
  stageHeight: string;
  delay: number;
}) {
  const reduce = useReducedMotion();
  const isWinner = result.position === 1;
  return (
    <motion.div
      initial={reduce ? false : { clipPath: 'inset(0 100% 0 0)' }}
      whileInView={reduce ? undefined : { clipPath: 'inset(0 0% 0 0)' }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.78, delay, ease: [0.16, 1, 0.3, 1] }}
      className={`relative flex flex-col justify-between overflow-hidden border-t-2 pt-5 pb-6 px-5 ${orderClass} ${stageHeight}`}
      style={{
        borderTopColor: result.constructor.color,
        backgroundImage: `linear-gradient(180deg, ${result.constructor.color}14 0%, rgba(9, 14, 27, 0.35) 55%, rgba(4, 6, 14, 0) 100%)`,
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="num text-[13px] font-medium" style={{ color: result.constructor.color }}>
          P{result.position}
        </span>
        <span className="text-[12px] text-ash">{result.constructor.shortName}</span>
      </div>

      <div className="mt-8">
        <p
          className={`display-monument text-chalk ${
            isWinner
              ? 'text-[clamp(2.4rem,5vw,4.6rem)]'
              : 'text-[clamp(2rem,3.8vw,3.4rem)]'
          }`}
        >
          {result.driver.familyName}
        </p>
        <p className="mt-1.5 text-[13px] text-ash">{result.driver.fullName}</p>

        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-t border-line/80 pt-3">
          <span className="num text-[14px] font-medium text-chalk">
            {result.timeFormatted ?? result.status}
          </span>
          <span className="num text-[12px] text-ash-dim">
            Grid {result.grid || 'PL'} · {formatPoints(result.points)} pts
          </span>
        </div>
      </div>
    </motion.div>
  );
}

export function LastRaceScene({
  race,
  roundNumber,
  raceName,
  results,
  sessions,
  sessionsLoading,
}: LastRaceSceneProps) {
  const [showAll, setShowAll] = useState(false);
  const p1 = results[0];
  const p2 = results[1];
  const p3 = results[2];
  const visibleResults = showAll ? results : results.slice(0, 10);

  return (
    <section
      id="last-race"
      aria-label="The last race podium and classification"
      className="relative border-t border-line/70 bg-ink"
    >
      <div className="shell py-28 sm:py-32">
        {/* Scene header */}
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
          <div>
            <p className="text-[13px] text-ash">
              {race
                ? `The last race · ${race.circuit.name}, ${race.circuit.locality}`
                : 'The last race'}
            </p>
            <h2 className="display-cut mt-2.5 text-[clamp(2.2rem,5vw,4.4rem)] text-chalk">
              {raceName || 'Abu Dhabi Grand Prix'}
            </h2>
          </div>
          <Link
            to={roundNumber ? `/results?round=${roundNumber}` : '/results'}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ash transition-colors hover:text-chalk"
          >
            Full race archive
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>

        {/* Architectural Podium Stage: P2 · P1 (elevated) · P3 */}
        {p1 && p2 && p3 ? (
          <div className="mt-12 grid items-end gap-6 md:grid-cols-[1fr_1.15fr_1fr] md:gap-5">
            <PodiumStep
              result={p2}
              orderClass="order-2 md:order-1"
              stageHeight="md:min-h-[260px]"
              delay={0.08}
            />
            <PodiumStep
              result={p1}
              orderClass="order-1 md:order-2"
              stageHeight="md:min-h-[325px]"
              delay={0}
            />
            <PodiumStep
              result={p3}
              orderClass="order-3 md:order-3"
              stageHeight="md:min-h-[235px]"
              delay={0.14}
            />
          </div>
        ) : null}

        {/* Classification table + OpenF1 session replays below */}
        <div className="mt-16 grid gap-14 lg:grid-cols-[1.28fr_0.72fr]">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-4 pb-4">
              <h3 className="text-[14px] font-medium text-chalk">Classification</h3>
              {results.length > 10 ? (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12px] text-ash transition-colors hover:text-chalk"
                >
                  {showAll ? 'Show top 10' : `Show all ${results.length}`}
                  {showAll ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
              ) : null}
            </div>

            {visibleResults.length > 0 ? (
              <div className="overflow-x-auto border-y border-line">
                <table className="w-full min-w-[540px] border-collapse">
                  <thead>
                    <tr className="border-b border-line text-[11px] font-medium text-ash-dim">
                      <th className="py-2.5 pl-2 pr-3 text-right">Pos</th>
                      <th className="px-3 py-2.5 text-left">Driver</th>
                      <th className="px-3 py-2.5 text-left">Team</th>
                      <th className="px-3 py-2.5 text-right">Grid</th>
                      <th className="px-3 py-2.5 text-right">Laps</th>
                      <th className="px-3 py-2.5 text-right">Time / status</th>
                      <th className="py-2.5 pl-3 pr-2 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleResults.map((result) => (
                      <tr key={`${result.position}-${result.driver.id}`} className="data-row border-b border-line/50 last:border-b-0">
                        <td className="num py-2.5 pl-2 pr-3 text-right text-[12px] text-ash-dim">
                          {String(result.position).padStart(2, '0')}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="inline-block h-3.5 w-[2.5px] shrink-0"
                              style={{ backgroundColor: result.constructor.color }}
                              aria-hidden
                            />
                            <span className="text-[13.5px] font-medium text-chalk">
                              {result.driver.fullName}
                            </span>
                            {result.fastestLapRank === 1 ? (
                              <span className="num text-[10px] text-chalk/80">FL</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-ash">
                          {result.constructor.shortName}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-[12px] text-ash">
                          {result.grid || 'PL'}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-[12px] text-ash">
                          {result.laps}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-[12px] text-chalk">
                          {result.timeFormatted ?? result.status}
                        </td>
                        <td className="num py-2.5 pl-3 pr-2 text-right text-[12.5px] font-medium text-chalk">
                          {formatPoints(result.points)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="border-y border-line py-8 text-[13.5px] text-ash">
                No classification available yet.
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between gap-4 pb-4">
              <h3 className="text-[14px] font-medium text-chalk">Session replays</h3>
              <Link
                to="/live"
                className="inline-flex items-center gap-1 text-[12px] text-ash transition-colors hover:text-chalk"
              >
                Telemetry deck
                <ArrowUpRight className="size-3.5" />
              </Link>
            </div>

            {sessionsLoading && sessions.length === 0 ? (
              <div className="divide-y divide-line/60 border-y border-line">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="h-[58px] animate-pulse bg-white/[0.015]" />
                ))}
              </div>
            ) : sessions.length > 0 ? (
              <div className="divide-y divide-line/70 border-y border-line">
                {sessions.slice(0, 6).map((session) => (
                  <Link
                    key={session.sessionKey}
                    to={`/live?session=${session.sessionKey}`}
                    className="data-row flex items-center justify-between gap-3 px-2 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-chalk">
                        {session.circuitShortName} · {session.name}
                      </p>
                      <p className="mt-0.5 text-[12px] text-ash-dim">
                        {session.type}, {session.countryName}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="num text-[11px] text-ash">{relativeTime(session.dateStart)}</span>
                      <span className="num text-[10.5px] text-ash-dim">
                        {session.isLive ? 'Live' : 'Replay'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="border-y border-line py-8 text-[13.5px] text-ash">
                No OpenF1 replay sessions are cached right now.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
