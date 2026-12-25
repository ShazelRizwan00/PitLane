import { Volume2, VolumeX } from 'lucide-react';
import type { Lap, TelemetryPoint } from '@shared/schemas';
import { SelectMenu, type SelectOption } from '@/components/ui/SelectMenu';
import { formatLapTime } from '@/lib/format';

const LED_COUNT = 15;

/**
 * Scene 2 — Cockpit (Sticky Pinned Full-Width HUD).
 * Stays pinned directly below the global header while scrolling through
 * Scene 3 (The Lap) and Scene 4 (Ghost Battle).
 */
export function CockpitHud({
  sessionOptions,
  selectedKey,
  onSelectSession,
  driverOptions,
  selectedDriver,
  onSelectDriver,
  lapOptions,
  selectedLapNumber,
  onSelectLap,
  activeLap,
  activeDriverCode,
  activeDriverTeam,
  teamColor,
  sample,
  sampleTime,
  lapDuration,
  currentSector,
  audioEnabled,
  onToggleAudio,
  carLabel,
  isMismatchRig,
}: {
  sessionOptions: SelectOption[];
  selectedKey: number | null;
  onSelectSession: (key: number) => void;
  driverOptions: SelectOption[];
  selectedDriver: number | null;
  onSelectDriver: (driverNumber: number) => void;
  lapOptions: SelectOption[];
  selectedLapNumber: number | null;
  onSelectLap: (lapNumber: number) => void;
  activeLap: Lap | null;
  activeDriverCode: string;
  activeDriverTeam: string;
  teamColor: string;
  sample: TelemetryPoint | null;
  sampleTime: number;
  lapDuration: number;
  currentSector: 'S1' | 'S2' | 'S3' | null;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  carLabel: string;
  isMismatchRig: boolean;
}) {
  const speed = sample ? Math.round(sample.speed) : 0;
  const gear = sample ? sample.gear : 0;
  const rpm = sample ? Math.round(sample.rpm) : 0;
  const throttle = sample ? Math.min(100, Math.max(0, Math.round(sample.throttle))) : 0;
  const rawBrake = sample ? sample.brake : 0;
  const brakePct = rawBrake > 1 ? Math.min(100, Math.round(rawBrake)) : rawBrake > 0 ? 100 : 0;

  const rpmRatio =
    rpm > 0
      ? Math.min(1, Math.max(0, (rpm - 7_500) / 5_100))
      : Math.min(1, Math.max(0, speed / 335));
  const litLeds = Math.round(rpmRatio * LED_COUNT);

  return (
    <div
      id="scene-cockpit"
      className="sticky top-[72px] z-30 border-y border-white/10 bg-[#04060E]/92 backdrop-blur-md"
    >
      <div className="shell py-3 sm:py-3.5">
        {/* Top Row: Session / Driver / Lap Selectors */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-end lg:gap-3">
            <div className="flex flex-col gap-1">
              <span className="num text-[9.5px] uppercase tracking-[0.16em] text-ash-dim">Session</span>
              <SelectMenu
                value={selectedKey ? String(selectedKey) : ''}
                options={sessionOptions}
                onChange={(val) => onSelectSession(Number(val))}
                placeholder="Select session"
                searchable
                ariaLabel="Select OpenF1 session"
                className="w-full lg:w-[235px]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="num text-[9.5px] uppercase tracking-[0.16em] text-ash-dim">Driver</span>
              <SelectMenu
                value={selectedDriver ? String(selectedDriver) : ''}
                options={driverOptions}
                onChange={(val) => onSelectDriver(Number(val))}
                placeholder="Select driver"
                searchable
                ariaLabel="Select telemetry driver"
                className="w-full lg:w-[195px]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="num text-[9.5px] uppercase tracking-[0.16em] text-ash-dim">Lap</span>
              <SelectMenu
                value={selectedLapNumber ? String(selectedLapNumber) : ''}
                options={lapOptions}
                onChange={(val) => onSelectLap(Number(val))}
                placeholder="Select lap"
                searchable
                ariaLabel="Select lap"
                className="w-full lg:w-[180px]"
              />
            </div>
          </div>

          <div className="hidden items-center gap-3 text-[10px] text-ash-dim xl:flex">
            <span className="num uppercase tracking-[0.14em]">
              {isMismatchRig
                ? `Rig: ${carLabel} (visual) ← ${activeDriverCode}`
                : `${activeDriverTeam} · ${carLabel}`}
            </span>
            <button
              type="button"
              onClick={onToggleAudio}
              aria-pressed={audioEnabled}
              title="Toggle optional RPM-tied engine synthesizer"
              className={`num inline-flex items-center gap-1 rounded-[3px] border px-2 py-1 text-[10px] uppercase tracking-[0.1em] transition-colors ${
                audioEnabled
                  ? 'border-accent/60 bg-accent/15 text-chalk'
                  : 'border-white/10 text-ash-dim hover:border-white/30 hover:text-chalk'
              }`}
            >
              {audioEnabled ? <Volume2 className="size-3 text-accent" /> : <VolumeX className="size-3" />}
              {audioEnabled ? 'Audio on' : 'Audio off'}
            </button>
          </div>
        </div>

        {/* Bottom Row: Enormous HUD Metrics + 15-LED Shift Lights + Pedal Bars */}
        <div className="mt-3 flex flex-col gap-3 border-t border-white/[0.07] pt-3 md:flex-row md:items-center md:justify-between">
          {/* Speed & Gear focal block */}
          <div className="flex items-end gap-5 sm:gap-8">
            <div className="flex items-baseline gap-1.5">
              <span
                className="num font-display text-[clamp(2.2rem,4.4vw,3.6rem)] font-extrabold leading-none tracking-[-0.03em] text-chalk"
                style={{ fontStretch: '78%' }}
              >
                {speed}
              </span>
              <span className="num text-[10px] uppercase tracking-[0.12em] text-ash-dim">km/h</span>
            </div>

            <div className="flex items-baseline gap-1.5 border-l border-white/10 pl-4 sm:pl-6">
              <span className="num text-[9.5px] uppercase tracking-[0.14em] text-ash-dim">G</span>
              <span
                className="num font-display text-[clamp(2.2rem,4.4vw,3.6rem)] font-extrabold leading-none"
                style={{ color: gear === 0 ? '#949db0' : teamColor, fontStretch: '78%' }}
              >
                {gear === 0 ? 'N' : gear}
              </span>
            </div>

            {/* 15-LED Shift Light + RPM */}
            <div className="hidden flex-col gap-1.5 border-l border-white/10 pl-5 sm:flex">
              <div className="flex items-center gap-[3px]" aria-label={`Engine RPM ${rpm}`}>
                {Array.from({ length: LED_COUNT }).map((_, i) => {
                  const lit = i < litLeds;
                  const color = i < 5 ? '#22c55e' : i < 10 ? '#ff1e32' : '#29b6ff';
                  return (
                    <span
                      key={i}
                      className="h-2 w-2 rounded-full transition-opacity duration-75"
                      style={{
                        backgroundColor: lit ? color : '#151c2e',
                        boxShadow: lit ? `0 0 7px ${color}` : 'none',
                        opacity: lit ? 1 : 0.75,
                      }}
                    />
                  );
                })}
              </div>
              <div className="num flex items-center gap-3 text-[10.5px] text-ash">
                <span>{rpm > 0 ? `${rpm.toLocaleString()} RPM` : 'RPM —'}</span>
                {currentSector ? (
                  <span className="rounded-[2px] border border-white/15 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-chalk">
                    {currentSector}
                  </span>
                ) : null}
                <span className="text-ash-dim">
                  {sampleTime.toFixed(2)}s / {lapDuration > 0 ? `${lapDuration.toFixed(2)}s` : '—'}
                </span>
                {activeLap?.duration ? (
                  <span className="hidden text-chalk/80 md:inline">
                    L{activeLap.lapNumber} · {formatLapTime(activeLap.duration)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Horizontal Throttle & Brake Bars (strictly 0–100%) */}
          <div className="grid grid-cols-2 gap-3 md:w-[330px] lg:w-[380px]">
            <div className="space-y-1">
              <div className="num flex items-center justify-between text-[10px] uppercase tracking-[0.12em]">
                <span className="text-ash-dim">Throttle</span>
                <span className="text-chalk">{throttle}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-[2px] bg-white/[0.08]">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{ width: `${throttle}%`, backgroundColor: teamColor }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="num flex items-center justify-between text-[10px] uppercase tracking-[0.12em]">
                <span className={brakePct > 0 ? 'text-accent' : 'text-ash-dim'}>Brake</span>
                <span className={brakePct > 0 ? 'text-accent font-medium' : 'text-chalk'}>
                  {brakePct}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-[2px] bg-white/[0.08]">
                <div
                  className="h-full bg-accent transition-[width] duration-75"
                  style={{
                    width: `${brakePct}%`,
                    boxShadow: brakePct > 0 ? '0 0 12px rgba(255,30,50,0.65)' : 'none',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
