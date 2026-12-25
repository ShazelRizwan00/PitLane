import { useMemo } from 'react';
import type { RaceResult } from '@shared/schemas';
import { computeRaceMoments, formatStartedLabel } from './resultsUtils';

/**
 * Scene 6 — Race Moments.
 * Four large editorial cards: Fastest Lap, Biggest Gain, Biggest Drop, and Retirements.
 */
export function RaceMomentsScene({ rows }: { rows: RaceResult[] }) {
  const moments = useMemo(() => computeRaceMoments(rows), [rows]);

  return (
    <section
      id="scene-moments"
      aria-labelledby="scene-moments-heading"
      className="border-b border-white/10 bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-6">
        <div>
          <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
            Race moments · Key swings
          </p>
          <h2
            id="scene-moments-heading"
            className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
            style={{ fontStretch: '72%' }}
          >
            Defining stats
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-px bg-white/12 sm:grid-cols-2">
          {/* Fastest Lap */}
          <article className="bg-[#04060E] p-7 sm:p-9">
            <p className="num text-[10.5px] uppercase tracking-[0.2em] text-[#d8b4fe]">Fastest lap</p>
            <p
              className="num font-display mt-3 text-[clamp(2.2rem,4.8vw,3.6rem)] font-extrabold leading-none text-chalk"
              style={{ fontStretch: '74%' }}
            >
              {moments.fastestLap?.fastestLapTime ?? '—'}
            </p>
            <p className="mt-3 text-[14px] text-ash">
              {moments.fastestLap ? (
                <>
                  <strong className="text-chalk">{moments.fastestLap.driver.fullName}</strong> ·{' '}
                  {moments.fastestLap.constructor.name}
                  {moments.fastestLap.averageSpeed
                    ? ` · ${moments.fastestLap.averageSpeed.toFixed(1)} km/h avg`
                    : ''}
                </>
              ) : (
                'Not published'
              )}
            </p>
          </article>

          {/* Biggest Gain */}
          <article className="bg-[#04060E] p-7 sm:p-9">
            <p className="num text-[10.5px] uppercase tracking-[0.2em] text-cyan">Biggest gain</p>
            <p
              className="num font-display mt-3 text-[clamp(2.2rem,4.8vw,3.6rem)] font-extrabold leading-none text-chalk"
              style={{ fontStretch: '74%' }}
            >
              {moments.biggestGain ? `+${moments.biggestGain.positionsGained} places` : '0'}
            </p>
            <p className="mt-3 text-[14px] text-ash">
              {moments.biggestGain ? (
                <>
                  <strong className="text-chalk">{moments.biggestGain.driver.fullName}</strong> ·{' '}
                  {formatStartedLabel(moments.biggestGain.grid)} → P{moments.biggestGain.position}
                </>
              ) : (
                'No gainers'
              )}
            </p>
          </article>

          {/* Biggest Drop */}
          <article className="bg-[#04060E] p-7 sm:p-9">
            <p className="num text-[10.5px] uppercase tracking-[0.2em] text-amber">Biggest drop</p>
            <p
              className="num font-display mt-3 text-[clamp(2.2rem,4.8vw,3.6rem)] font-extrabold leading-none text-chalk"
              style={{ fontStretch: '74%' }}
            >
              {moments.biggestDrop ? `${moments.biggestDrop.positionsGained} places` : '0'}
            </p>
            <p className="mt-3 text-[14px] text-ash">
              {moments.biggestDrop ? (
                <>
                  <strong className="text-chalk">{moments.biggestDrop.driver.fullName}</strong> ·{' '}
                  {formatStartedLabel(moments.biggestDrop.grid)} → P{moments.biggestDrop.position}
                </>
              ) : (
                'No classified drops'
              )}
            </p>
          </article>

          {/* Retirements */}
          <article className="bg-[#04060E] p-7 sm:p-9">
            <p className="num text-[10.5px] uppercase tracking-[0.2em] text-accent">Retirements</p>
            <p
              className="num font-display mt-3 text-[clamp(2.2rem,4.8vw,3.6rem)] font-extrabold leading-none text-chalk"
              style={{ fontStretch: '74%' }}
            >
              {moments.retirements.length}{' '}
              <span className="text-[0.45em] font-medium text-ash-dim">
                {moments.retirements.length === 1 ? 'non-finisher' : 'non-finishers'}
              </span>
            </p>
            <p className="num mt-3 text-[12.5px] text-ash">
              {moments.retirements.length === 0
                ? '100% finish rate across the field'
                : moments.retirements
                    .map((r) => `${r.driver.code} (L${r.laps})`)
                    .join(' · ')}
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
