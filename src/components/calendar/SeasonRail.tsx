import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Race, SeasonRoundResults } from '@shared/schemas';
import { getRoundPodium, roundShortCode } from './calendarUtils';

/**
 * Scene 4 — Season Rail.
 * Persistent timeline of all 23 rounds with Previous / Next controls,
 * sprint indicators, keyboard nav hints, and one-click Grid View toggle.
 */
export function SeasonRail({
  rounds,
  seasonResults,
  activeRound,
  onSelectRound,
  onPrev,
  onNext,
  onOpenGrid,
}: {
  rounds: Race[];
  seasonResults: SeasonRoundResults[] | undefined;
  activeRound: number;
  onSelectRound: (round: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenGrid: () => void;
}) {
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeBtnRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activeRound]);

  if (rounds.length === 0) return null;

  return (
    <nav
      aria-label="Season round timeline"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/12 bg-[#04060E]/92 backdrop-blur-md"
    >
      <div className="shell flex items-center gap-2 py-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onPrev}
          disabled={activeRound <= 1}
          aria-label="Previous round"
          className="flex size-8 shrink-0 items-center justify-center rounded-[3px] border border-white/15 text-ash transition-colors hover:border-chalk hover:text-chalk disabled:opacity-30"
        >
          <ChevronLeft className="size-4" />
        </button>

        <div className="flex flex-1 items-center gap-1 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {rounds.map((race) => {
            const isActive = race.round === activeRound;
            const podium = getRoundPodium(race.round, seasonResults);
            const dotColor = podium?.winner.teamColor ?? 'rgba(243,239,230,0.35)';
            return (
              <button
                key={race.round}
                ref={isActive ? activeBtnRef : null}
                type="button"
                onClick={() => onSelectRound(race.round)}
                aria-current={isActive ? 'step' : undefined}
                title={`R${String(race.round).padStart(2, '0')} · ${race.name}${race.hasSprint ? ' (Sprint)' : ''}`}
                className={`num relative flex shrink-0 items-center gap-1.5 rounded-[3px] border px-2 py-1 text-[10px] uppercase tracking-[0.08em] transition-colors ${
                  isActive
                    ? 'border-chalk bg-white/12 text-chalk font-semibold'
                    : 'border-transparent text-ash-dim hover:border-white/15 hover:text-ash'
                }`}
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: dotColor }}
                  aria-hidden
                />
                <span>{roundShortCode(race)}</span>
                {race.hasSprint ? (
                  <span className="text-[9px] text-gold" aria-label="Sprint weekend">
                    ★
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onNext}
          disabled={activeRound >= rounds.length}
          aria-label="Next round"
          className="flex size-8 shrink-0 items-center justify-center rounded-[3px] border border-white/15 text-ash transition-colors hover:border-chalk hover:text-chalk disabled:opacity-30"
        >
          <ChevronRight className="size-4" />
        </button>

        <button
          type="button"
          onClick={onOpenGrid}
          className="num hidden shrink-0 items-center gap-1.5 rounded-[3px] border border-white/15 px-2.5 py-1.5 text-[10px] uppercase tracking-[0.12em] text-ash transition-colors hover:border-chalk hover:text-chalk sm:inline-flex"
        >
          <LayoutGrid className="size-3.5" />
          Grid
        </button>
      </div>
    </nav>
  );
}
