import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, Layers } from 'lucide-react';
import { Suspense, lazy, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PredictionApiResponse } from '@shared/prediction';
import type { DriverStanding, Race, RaceResult } from '@shared/schemas';
import { formatDateTime, formatPoints } from '@/lib/format';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';
import type { CarId } from '@/scene/modelMode';

const AiChamberScene = lazy(() => import('@/scene/AiChamberScene'));

interface SeasonFinaleSceneProps {
  carId: CarId;
  race: Race | undefined;
  roundNumber: number | null;
  results: RaceResult[];
  standings: DriverStanding[];
  prediction: PredictionApiResponse | undefined;
  predictionLoading: boolean;
  predictionError: boolean;
}

function outcomeLabel(predictedPos: number, actual: RaceResult | undefined): {
  text: string;
  tone: 'exact' | 'podium' | 'neutral';
} {
  if (!actual) return { text: 'No finish', tone: 'neutral' };
  if (actual.position === predictedPos) return { text: `Exact P${actual.position}`, tone: 'exact' };
  if (actual.position <= 3 && predictedPos <= 3) return { text: `Finished P${actual.position}`, tone: 'podium' };
  const isDnf =
    actual.status.trim().toLowerCase() !== 'finished' &&
    !actual.status.trim().toLowerCase().startsWith('+') &&
    actual.status.trim().toLowerCase() !== 'lapped';
  if (isDnf) return { text: `DNF (P${actual.position})`, tone: 'neutral' };
  return { text: `Finished P${actual.position}`, tone: 'neutral' };
}

export function SeasonFinaleScene({
  carId,
  race,
  roundNumber,
  results,
  standings,
  prediction,
  predictionLoading,
  predictionError,
}: SeasonFinaleSceneProps) {
  const reduce = useReducedMotion();
  const [xray, setXray] = useState(false);

  const driverMetaById = useMemo(() => {
    const map = new Map<string, { fullName: string; color: string; shortTeam: string }>();
    for (const s of standings) {
      map.set(s.driver.id, {
        fullName: s.driver.fullName,
        color: s.constructor.color,
        shortTeam: s.constructor.shortName,
      });
      map.set(s.driver.code, {
        fullName: s.driver.fullName,
        color: s.constructor.color,
        shortTeam: s.constructor.shortName,
      });
    }
    for (const r of results) {
      map.set(r.driver.id, {
        fullName: r.driver.fullName,
        color: r.constructor.color,
        shortTeam: r.constructor.shortName,
      });
      map.set(r.driver.code, {
        fullName: r.driver.fullName,
        color: r.constructor.color,
        shortTeam: r.constructor.shortName,
      });
    }
    return map;
  }, [standings, results]);

  const actualById = useMemo(() => {
    const map = new Map<string, RaceResult>();
    for (const r of results) {
      map.set(r.driver.id, r);
      map.set(r.driver.code, r);
    }
    return map;
  }, [results]);

  const entries = prediction?.prediction?.entries.slice(0, 6) ?? [];
  const actualTop6 = results.slice(0, 6);
  const winnerColor = actualTop6[0]?.constructor.color ?? '#f3efe6';

  const accuracySummary = useMemo(() => {
    if (entries.length === 0 || results.length === 0) return null;
    const predictedPodium = new Set(entries.slice(0, 3).map((e) => e.code));
    const actualPodium = results.slice(0, 3).map((r) => r.driver.code);
    const podiumHits = actualPodium.filter((code) => predictedPodium.has(code)).length;
    const exactCalls = entries
      .map((entry, idx) => {
        const actual = actualById.get(entry.driverId) ?? actualById.get(entry.code);
        return actual && actual.position === idx + 1 ? `${entry.code} (P${actual.position})` : null;
      })
      .filter((v): v is string => v !== null);
    const winnerActual = actualTop6[0];
    const winnerRank = winnerActual
      ? (prediction?.prediction?.entries.findIndex(
          (e) => e.driverId === winnerActual.driver.id || e.code === winnerActual.driver.code
        ) ?? -1) + 1
      : 0;
    return { podiumHits, exactCalls, winnerActual, winnerRank };
  }, [entries, results, actualById, actualTop6, prediction]);

  const dateLine = race
    ? `Round ${race.round} · ${race.circuit.name}, ${race.circuit.locality} · ${formatDateTime(race.isoDateTime).split(',')[0]} ${race.season}`
    : roundNumber
      ? `Round ${roundNumber} · Season finale`
      : 'Season finale';

  return (
    <section
      id="finale"
      aria-label="Season finale forecast versus actual result"
      className="floodlight-wash relative overflow-hidden bg-ink"
    >
      {/* Full-bleed subtle 3D chamber backdrop under deep #04060E floodlight mattes */}
      <div className="pointer-events-none absolute inset-0 opacity-28">
        <ViewportCanvasGate minHeight="100%" className="h-full w-full" label="Preparing Yas Marina backdrop">
          <Suspense fallback={null}>
            <AiChamberScene
              carId={carId}
              accentColor={winnerColor}
              scanTrigger={roundNumber ?? 0}
              xray={xray}
              reducedMotion={Boolean(reduce)}
            />
          </Suspense>
        </ViewportCanvasGate>
      </div>

      {/* Seamless #04060E vertical mattes matching the Hero handoff */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-ink via-ink/90 to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-ink via-ink/90 to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_68%_at_50%_50%,rgba(4,6,14,0.48)_0%,rgba(4,6,14,0.88)_68%,#04060e_100%)]"
        aria-hidden
      />

      <div className="shell relative z-10 py-24 sm:py-32">
        {/* Title card header with light-wipe entrance */}
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
          <motion.div
            initial={reduce ? false : { clipPath: 'inset(0 100% 0 0)' }}
            whileInView={reduce ? undefined : { clipPath: 'inset(0 0% 0 0)' }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-4xl"
          >
            <p className="text-[13px] text-ash">{dateLine}</p>
            <h2 className="display-cut mt-3 text-[clamp(2.6rem,7.2vw,6.4rem)] text-chalk">
              {race ? race.name : 'Abu Dhabi Grand Prix'}
            </h2>
            <p className="mt-4 max-w-[58ch] text-[14.5px] leading-relaxed text-ash">
              The final round has run. Pre-race model win probabilities sit directly beside the official classification so you can inspect every call the model nailed and missed.
            </p>
          </motion.div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setXray((v) => !v)}
              aria-pressed={xray}
              data-testid="finale-xray-toggle"
              className={`inline-flex items-center gap-2 rounded-[3px] border px-3.5 py-2 text-[12px] font-medium transition-colors ${
                xray
                  ? 'border-chalk/70 bg-chalk/12 text-chalk'
                  : 'border-line-bright bg-ink/80 text-ash hover:border-chalk/45 hover:text-chalk'
              }`}
            >
              <Layers className="size-3.5" />
              {xray ? 'X-Ray active' : 'X-Ray view'}
            </button>
          </div>
        </div>

        {/* Side-by-side Forecast vs Actual Hairline Ledger */}
        <div className="mt-10 grid gap-12 lg:grid-cols-2 lg:gap-14">
          {/* LEFT: Pre-race AI forecast */}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4">
              <h3 className="text-[14px] font-medium text-chalk">Model forecast (pre-race)</h3>
              <span className="num text-[11px] text-ash-dim">
                {prediction?.prediction
                  ? `${prediction.prediction.modelVersion}${prediction.meta.stale ? ' · archived' : ''}`
                  : predictionLoading
                    ? 'Loading forecast…'
                    : 'Model unavailable'}
              </span>
            </div>

            {predictionLoading && entries.length === 0 ? (
              <div className="divide-y divide-line/60 border-y border-line">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-[52px] animate-pulse bg-white/[0.015]" />
                ))}
              </div>
            ) : entries.length > 0 ? (
              <div className="divide-y divide-line/70 border-y border-line">
                {entries.map((entry, idx) => {
                  const meta = driverMetaById.get(entry.driverId) ?? driverMetaById.get(entry.code);
                  const actual = actualById.get(entry.driverId) ?? actualById.get(entry.code);
                  const outcome = outcomeLabel(idx + 1, actual);
                  const pct = entry.winProbability * 100;
                  const maxPct = Math.max((entries[0]?.winProbability ?? 0.25) * 100, 1);
                  const barWidth = Math.max(4, (pct / maxPct) * 100);

                  return (
                    <div
                      key={entry.driverId}
                      className="grid grid-cols-[2.2rem_1fr_auto] items-center gap-x-3 py-3 sm:grid-cols-[2.4rem_minmax(0,1fr)_5.5rem_3.6rem_5.6rem]"
                    >
                      <span className="num text-[12px] text-ash-dim">P{idx + 1}</span>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-4 w-[2.5px] shrink-0"
                          style={{ backgroundColor: meta?.color ?? '#949db0' }}
                          aria-hidden
                        />
                        <span className="truncate text-[13.5px] font-medium text-chalk">
                          {meta?.fullName ?? entry.code}
                        </span>
                        <span className="num hidden text-[11px] text-ash-dim sm:inline">{entry.code}</span>
                      </div>
                      <div className="hidden h-[2px] w-full bg-line sm:block" aria-hidden>
                        <div
                          className="h-full"
                          style={{ width: `${barWidth}%`, backgroundColor: meta?.color ?? '#f3efe6' }}
                        />
                      </div>
                      <span className="num text-right text-[12.5px] text-chalk">{pct.toFixed(1)}%</span>
                      <span
                        className={`num hidden text-right text-[11px] sm:inline ${
                          outcome.tone === 'exact'
                            ? 'font-medium text-chalk'
                            : 'text-ash'
                        }`}
                      >
                        {outcome.text}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="border-y border-line py-8 text-[13.5px] text-ash">
                {predictionError
                  ? 'No archived forecast was stored for this round and the live inference endpoint is offline.'
                  : 'No pre-race forecast is available for this round yet.'}
              </div>
            )}
          </div>

          {/* RIGHT: Official Abu Dhabi finish */}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4">
              <h3 className="text-[14px] font-medium text-chalk">Official classification</h3>
              <span className="num text-[11px] text-ash-dim">
                {actualTop6[0] ? `${actualTop6[0].laps} laps` : 'Final result'}
              </span>
            </div>

            {actualTop6.length > 0 ? (
              <div className="divide-y divide-line/70 border-y border-line">
                {actualTop6.map((result) => (
                  <div
                    key={`${result.position}-${result.driver.id}`}
                    className="grid grid-cols-[2.2rem_1fr_auto] items-center gap-x-3 py-3 sm:grid-cols-[2.4rem_minmax(0,1fr)_5.4rem_6.2rem_2.6rem]"
                  >
                    <span className="num text-[12px] text-ash-dim">
                      {String(result.position).padStart(2, '0')}
                    </span>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-4 w-[2.5px] shrink-0"
                        style={{ backgroundColor: result.constructor.color }}
                        aria-hidden
                      />
                      <span className="truncate text-[13.5px] font-medium text-chalk">
                        {result.driver.fullName}
                      </span>
                    </div>
                    <span className="hidden truncate text-[12px] text-ash sm:inline">
                      {result.constructor.shortName}
                    </span>
                    <span className="num text-right text-[12px] text-chalk">
                      {result.timeFormatted ?? result.status}
                    </span>
                    <span className="num hidden text-right text-[12px] text-ash sm:inline">
                      {formatPoints(result.points)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border-y border-line py-8 text-[13.5px] text-ash">
                Classification data is still loading from Jolpica.
              </div>
            )}
          </div>
        </div>

        {/* Plain factual verdict derived directly from forecast vs result */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
          <p className="text-[13.5px] text-ash">
            {accuracySummary ? (
              <>
                <span className="text-chalk">
                  {accuracySummary.podiumHits} of 3 podium finishers
                </span>{' '}
                appeared in the model&apos;s top three
                {accuracySummary.winnerActual && accuracySummary.winnerRank > 0 ? (
                  <>
                    {' '}
                    · Winner {accuracySummary.winnerActual.driver.familyName} was ranked{' '}
                    <span className="num text-chalk">P{accuracySummary.winnerRank}</span> pre-race
                  </>
                ) : null}
                {accuracySummary.exactCalls.length > 0 ? (
                  <>
                    {' '}
                    · Exact call on{' '}
                    <span className="text-chalk">{accuracySummary.exactCalls.join(', ')}</span>
                  </>
                ) : null}
                .
              </>
            ) : (
              prediction?.message ?? 'Comparing pre-race win odds against official classification.'
            )}
          </p>

          <Link
            to={roundNumber ? `/predictions?round=${roundNumber}` : '/predictions'}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-chalk transition-opacity hover:opacity-75"
          >
            Full forecast archive
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
