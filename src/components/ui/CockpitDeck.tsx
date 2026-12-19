import { motion, useReducedMotion } from 'motion/react';
import type { Stint, TelemetryPoint } from '@shared/schemas';
import { compoundColor } from '@/lib/format';

const LED_COUNT = 15;

/**
 * Authentic F1 Steering-Wheel 15-LED Shift-Light Strip + Live Pedal & Gear Deck.
 * Reacts sample-by-sample to scrubbed telemetry.
 */
export function CockpitDeck({
  sample,
  teamColor,
}: {
  sample: TelemetryPoint | null;
  teamColor: string;
}) {
  const reduce = useReducedMotion();
  const speed = sample?.speed ?? 0;
  const throttle = sample?.throttle ?? 0;
  const brake = sample?.brake ?? 0;
  const gear = sample?.gear ?? 0;
  const rpm = sample?.rpm ?? 0;
  const drsOpen = (sample?.drs ?? 0) >= 10;

  // Map 7,500–12,600 RPM across 15 LEDs (5 green, 5 crimson, 5 cyan), falling back to speed if RPM is 0
  const rpmRatio =
    rpm > 0
      ? Math.min(1, Math.max(0, (rpm - 7_500) / 5_100))
      : Math.min(1, Math.max(0, speed / 335));
  const litLeds = Math.round(rpmRatio * LED_COUNT);

  const brakePct = brake > 1 ? Math.min(100, brake) : brake > 0 ? 100 : 0;

  return (
    <div className="flex flex-wrap items-center gap-5 border-l border-line pl-5">
      {/* 15-LED Shift Light + Digital Gear & Speed */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1" aria-label={`Engine RPM ${rpm}`}>
          {Array.from({ length: LED_COUNT }).map((_, i) => {
            const lit = i < litLeds;
            const color = i < 5 ? '#22c55e' : i < 10 ? '#ff1e32' : '#29b6ff';
            return (
              <span
                key={i}
                className="h-2 w-2 rounded-full transition-opacity duration-75"
                style={{
                  backgroundColor: lit ? color : '#1b243b',
                  boxShadow: lit ? `0 0 8px ${color}` : 'none',
                  opacity: lit ? 1 : 0.65,
                }}
              />
            );
          })}
        </div>

        <div className="flex items-baseline gap-4">
          <div>
            <span className="num text-[26px] font-semibold leading-none text-chalk">{speed}</span>
            <span className="num ml-1 text-[10px] text-ash-dim">km/h</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="num text-[10px] text-ash-dim">GEAR</span>
            <span className="num text-[22px] font-semibold leading-none text-gold">
              {gear === 0 ? 'N' : gear}
            </span>
          </div>
          <span className="num hidden text-[11px] text-ash sm:inline">
            {rpm > 0 ? `${rpm.toLocaleString()} rpm` : '—'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`num rounded-[2px] border px-2 py-0.5 text-[9.5px] font-medium ${
              drsOpen ? 'border-cyan/60 bg-cyan/15 text-cyan' : 'border-line text-ash-dim'
            }`}
          >
            {drsOpen ? 'DRS OPEN' : 'DRS CLOSED'}
          </span>
          <span
            className={`num rounded-[2px] border px-2 py-0.5 text-[9.5px] font-medium ${
              brakePct > 0 ? 'border-accent/60 bg-accent/15 text-accent' : 'border-line text-ash-dim'
            }`}
          >
            {brakePct > 0 ? 'BRAKE' : 'COAST'}
          </span>
        </div>
      </div>

      {/* Live Vertical Hydraulic Pedal Bars */}
      <div className="flex items-end gap-2.5 border-l border-line pl-4">
        <div className="flex flex-col items-center gap-1">
          <div className="relative h-14 w-3 overflow-hidden rounded-[2px] bg-line/70">
            <motion.div
              className="absolute inset-x-0 bottom-0 rounded-[2px]"
              style={{ backgroundColor: teamColor || '#29b6ff' }}
              animate={{ height: `${Math.min(100, Math.max(0, throttle))}%` }}
              transition={reduce ? { duration: 0 } : { duration: 0.08 }}
            />
          </div>
          <span className="num text-[9px] text-ash-dim">THR</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="relative h-14 w-3 overflow-hidden rounded-[2px] bg-line/70">
            <motion.div
              className="absolute inset-x-0 bottom-0 rounded-[2px] bg-accent"
              animate={{ height: `${brakePct}%` }}
              transition={reduce ? { duration: 0 } : { duration: 0.08 }}
            />
          </div>
          <span className="num text-[9px] text-ash-dim">BRK</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Lap-proportional multi-stint tyre strategy timeline grouped per driver.
 */
export function StintTimeline({
  stints,
  drivers,
}: {
  stints: Stint[];
  drivers: { number: number; code: string; teamColor: string }[];
}) {
  const maxLap = Math.max(...stints.map((s) => s.lapEnd), 1);

  const grouped = drivers
    .map((driver) => ({
      driver,
      items: stints
        .filter((s) => s.driverNumber === driver.number)
        .sort((a, b) => a.stintNumber - b.stintNumber),
    }))
    .filter((entry) => entry.items.length > 0)
    .slice(0, 12);

  if (grouped.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {grouped.map(({ driver, items }) => (
        <div key={driver.number} className="flex items-center gap-3">
          <div className="flex w-12 shrink-0 items-center gap-2">
            <span
              className="inline-block h-3.5 w-[3px] rounded-full"
              style={{ backgroundColor: driver.teamColor }}
              aria-hidden
            />
            <span className="num text-[11px] font-medium text-chalk">{driver.code}</span>
          </div>
          <div className="flex h-6 flex-1 items-center gap-0.5 overflow-hidden rounded-[3px] bg-ink-raised p-0.5">
            {items.map((stint) => {
              const lapsCount = Math.max(1, stint.lapEnd - stint.lapStart + 1);
              const widthPct = (lapsCount / maxLap) * 100;
              const color = compoundColor(stint.compound);
              const letter = stint.compound.trim().toUpperCase()[0] ?? 'U';
              return (
                <div
                  key={`${driver.number}-${stint.stintNumber}`}
                  title={`${stint.compound} · Laps ${stint.lapStart}–${stint.lapEnd} (${lapsCount} laps)`}
                  className="flex h-full items-center justify-center rounded-[2px] text-[9.5px] font-semibold text-ink transition-opacity hover:opacity-90"
                  style={{
                    width: `${Math.max(4, widthPct)}%`,
                    backgroundColor: color,
                  }}
                >
                  {widthPct > 9 ? `${letter} ${lapsCount}` : letter}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
