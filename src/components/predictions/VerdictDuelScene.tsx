import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PredictionEntry } from '@shared/prediction';
import type { RaceResult } from '@shared/schemas';
import { formatPoints } from '@/lib/format';
import { verdictLabel } from './pitWallUtils';
import { playWipeSwoosh } from './verdictAudio';

interface VerdictDuelSceneProps {
  round: number | null;
  entries: PredictionEntry[];
  actualResults: RaceResult[];
  afterRace: boolean;
  soundEnabled: boolean;
  metaForDriver: (driverId: string, code: string) => {
    fullName: string;
    familyName: string;
    shortTeam: string;
    color: string;
  };
}

/**
 * Scene 5 — Forecast vs Result (Pinned Floodlight Sweep Reveal).
 * On desktop: predicted podium stands alone in darkness, then a directional
 * Yas Marina floodlight sweep reveals the actual finish and verdict badges.
 * On mobile (<768px) or reduced motion: displays the full revealed verdict cleanly.
 */
export function VerdictDuelScene({
  round,
  entries,
  actualResults,
  afterRace,
  soundEnabled,
  metaForDriver,
}: VerdictDuelSceneProps) {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const swooshPlayedRef = useRef(false);
  const [revealed, setRevealed] = useState(false);
  const [manualToggle, setManualToggle] = useState<boolean | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    swooshPlayedRef.current = false;
    setManualToggle(null);
  }, [round]);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end end'],
  });

  // Floodlight sweep across the frame during scroll 0.34 → 0.62
  const sweepX = useTransform(scrollYProgress, [0.34, 0.62], ['-110%', '120%']);
  const sweepOpacity = useTransform(scrollYProgress, [0.33, 0.44, 0.56, 0.64], [0, 0.9, 0.7, 0]);
  const bgDriftX = useTransform(scrollYProgress, [0, 1], ['4%', '-5%']);

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (reduce || !isDesktop || actualResults.length === 0) return;
    const next = v >= 0.44;
    setRevealed(next);
    if (next && !swooshPlayedRef.current) {
      swooshPlayedRef.current = true;
      playWipeSwoosh(soundEnabled);
    }
  });

  const hasActual = actualResults.length > 0;
  const showVerdict = hasActual && (reduce || !isDesktop || manualToggle === true || (manualToggle === null && revealed));

  const actualByKey = useMemo(() => {
    const map = new Map<string, RaceResult>();
    for (const r of actualResults) {
      map.set(r.driver.id, r);
      map.set(r.driver.code, r);
    }
    return map;
  }, [actualResults]);

  const predRankByKey = useMemo(() => {
    const map = new Map<string, number>();
    entries.forEach((e, idx) => {
      map.set(e.driverId, idx + 1);
      map.set(e.code, idx + 1);
    });
    return map;
  }, [entries]);

  const predPodium = entries.slice(0, 3);
  const actualPodium = actualResults.slice(0, 3);

  // Drivers projected on the podium who fell outside the actual top 3
  const fellOffPodium = useMemo(() => {
    if (!hasActual) return [];
    const actualCodes = new Set(actualPodium.map((r) => r.driver.code));
    return predPodium
      .map((entry, idx) => {
        if (actualCodes.has(entry.code)) return null;
        const actual = actualByKey.get(entry.driverId) ?? actualByKey.get(entry.code);
        const meta = metaForDriver(entry.driverId, entry.code);
        return {
          code: entry.code,
          name: meta.fullName,
          color: meta.color,
          predPos: idx + 1,
          actualPos: actual?.position ?? null,
          verdict: verdictLabel(idx + 1, actual?.position ?? null),
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
  }, [hasActual, predPodium, actualPodium, actualByKey, metaForDriver]);

  const exactTop6 = useMemo(() => {
    if (!hasActual) return [];
    return entries
      .slice(0, 6)
      .map((entry, idx) => {
        const actual = actualByKey.get(entry.driverId) ?? actualByKey.get(entry.code);
        return actual && actual.position === idx + 1
          ? `${metaForDriver(entry.driverId, entry.code).fullName} (P${actual.position})`
          : null;
      })
      .filter((v): v is string => v !== null);
  }, [hasActual, entries, actualByKey, metaForDriver]);

  const canPin = hasActual && !reduce && isDesktop;
  const displayedPodium = showVerdict ? actualPodium : null;

  return (
    <section
      ref={sectionRef}
      id="verdict-duel"
      aria-label="Forecast versus actual podium verdict"
      className={`relative bg-ink ${canPin ? 'md:h-[200vh]' : 'py-20'}`}
    >
      <div
        className={`${
          canPin
            ? 'md:sticky md:top-0 md:flex md:min-h-screen md:flex-col md:justify-center md:overflow-hidden md:py-20'
            : ''
        } relative overflow-hidden`}
      >
        {/* Subtle parallax background type */}
        <motion.div
          aria-hidden
          style={reduce ? undefined : { x: bgDriftX }}
          className="display-monument pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 select-none whitespace-nowrap text-[clamp(8rem,22vw,20rem)] text-chalk/[0.02]"
        >
          {showVerdict ? 'THE VERDICT' : afterRace ? 'MODEL OUTPUT' : 'THE FORECAST'}
        </motion.div>

        {/* Directional floodlight sweep beam across the frame */}
        {canPin ? (
          <motion.div
            className="pointer-events-none absolute inset-0 z-20"
            style={{ opacity: sweepOpacity }}
            aria-hidden
          >
            <motion.div
              className="h-full w-[38vw] max-w-[520px]"
              style={{
                x: sweepX,
                background:
                  'linear-gradient(90deg, rgba(243,239,230,0) 0%, rgba(243,239,230,0.09) 48%, rgba(243,239,230,0.18) 65%, rgba(243,239,230,0) 100%)',
              }}
            />
          </motion.div>
        ) : null}

        <div className="shell relative z-10">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-[13px] text-ash">
                {!hasActual
                  ? afterRace
                    ? 'Model output · race classification pending'
                    : 'Pre-race forecast · race has not yet run'
                  : showVerdict
                    ? 'Floodlight verdict · actual finish revealed'
                    : 'Scroll to sweep the floodlights and reveal the real finish'}
              </p>
              <h2 className="display-cut mt-2 text-[clamp(2.2rem,5vw,4.2rem)] text-chalk">
                {showVerdict
                  ? 'The verdict'
                  : afterRace
                    ? 'Model top three'
                    : 'Predicted podium'}
              </h2>
            </div>

            {hasActual ? (
              <button
                type="button"
                data-testid="toggle-verdict-state"
                onClick={() => setManualToggle((cur) => (cur === null ? !revealed : !cur))}
                className="rounded-[3px] border border-line-bright px-3.5 py-1.5 text-[12px] font-medium text-chalk transition-colors hover:border-chalk/60"
              >
                {showVerdict ? 'Show model podium' : 'Reveal actual finish'}
              </button>
            ) : null}
          </div>

          {/* Stage: Either Forecast-Only in Darkness OR Revealed Actual Podium with Verdict Badges */}
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {displayedPodium
              ? displayedPodium.map((result) => {
                  const predRank =
                    predRankByKey.get(result.driver.id) ??
                    predRankByKey.get(result.driver.code) ??
                    null;
                  const verdict = verdictLabel(predRank ?? result.position, result.position);
                  return (
                    <motion.div
                      key={result.driver.id}
                      layout={!reduce}
                      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                      className="flex min-h-[250px] flex-col justify-between border-t-2 px-5 py-6"
                      style={{
                        borderTopColor: result.constructor.color,
                        backgroundImage: `linear-gradient(180deg, ${result.constructor.color}16 0%, rgba(9, 14, 27, 0.25) 60%, transparent 100%)`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="num text-[13px] font-medium"
                          style={{ color: result.constructor.color }}
                        >
                          Actual P{result.position}
                        </span>
                        <span
                          className={`num rounded-[2px] border px-2 py-0.5 text-[11px] font-medium ${
                            verdict.tone === 'called'
                              ? 'border-[#27f4d2]/60 text-[#27f4d2]'
                              : 'border-line-bright text-chalk'
                          }`}
                        >
                          {verdict.label}
                        </span>
                      </div>

                      <div className="mt-8">
                        <p className="display-monument text-[clamp(2.2rem,4.4vw,3.6rem)] text-chalk">
                          {result.driver.familyName}
                        </p>
                        <p className="mt-1.5 text-[13px] text-ash">{result.constructor.shortName}</p>
                        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-t border-line/80 pt-3">
                          <span className="num text-[14px] font-medium text-chalk">
                            {result.timeFormatted ?? result.status}
                          </span>
                          <span className="num text-[12px] text-ash-dim">
                            {predRank !== null ? `Model P${predRank}` : 'Unranked'} ·{' '}
                            {formatPoints(result.points)} pts
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })
              : predPodium.map((entry, idx) => {
                  const meta = metaForDriver(entry.driverId, entry.code);
                  return (
                    <motion.div
                      key={entry.driverId}
                      layout={!reduce}
                      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                      className="flex min-h-[250px] flex-col justify-between border-t-2 px-5 py-6"
                      style={{
                        borderTopColor: meta.color,
                        backgroundImage: `linear-gradient(180deg, ${meta.color}12 0%, rgba(9, 14, 27, 0.22) 55%, transparent 100%)`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="num text-[13px] font-medium" style={{ color: meta.color }}>
                          Model P{idx + 1}
                        </span>
                        <span className="num text-[12px] text-ash-dim">
                          Exp P{Number.isInteger(entry.expectedPosition) ? entry.expectedPosition : entry.expectedPosition.toFixed(1)}
                        </span>
                      </div>

                      <div className="mt-8">
                        <p className="display-monument text-[clamp(2.2rem,4.4vw,3.6rem)] text-chalk">
                          {meta.familyName}
                        </p>
                        <p className="mt-1.5 text-[13px] text-ash">{meta.shortTeam}</p>
                        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-t border-line/80 pt-3">
                          <span className="num text-[18px] font-medium text-chalk">
                            {(entry.winProbability * 100).toFixed(1)}%
                          </span>
                          <span className="num text-[12px] text-ash-dim">
                            Podium {(entry.podiumProbability * 100).toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
          </div>

          {/* Fell off model podium + Exact calls */}
          {showVerdict && (fellOffPodium.length > 0 || exactTop6.length > 0) ? (
            <div className="mt-8 flex flex-col justify-between gap-4 border-t border-line pt-5 lg:flex-row lg:items-center">
              {fellOffPodium.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11.5px] uppercase tracking-[0.12em] text-ash-dim">
                    Fell off model podium
                  </p>
                  {fellOffPodium.map((item) => (
                    <p key={item.code} className="text-[13.5px] text-ash">
                      <span
                        className="mr-2 inline-block h-2.5 w-[2.5px] align-middle"
                        style={{ backgroundColor: item.color }}
                        aria-hidden
                      />
                      <span className="font-medium text-chalk">{item.name}</span> · Model P
                      {item.predPos} →{' '}
                      <span className="num text-chalk">
                        {item.actualPos !== null ? `Finished P${item.actualPos}` : 'No finish'}
                      </span>{' '}
                      ({item.verdict.label})
                    </p>
                  ))}
                </div>
              ) : null}

              {exactTop6.length > 0 ? (
                <div className="lg:text-right">
                  <p className="text-[11.5px] uppercase tracking-[0.12em] text-ash-dim">
                    Exact calls in top 6
                  </p>
                  <p className="mt-1 text-[13.5px] text-[#27f4d2]">{exactTop6.join(', ')}</p>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
