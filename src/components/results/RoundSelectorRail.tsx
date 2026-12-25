import { ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Race, SeasonRoundResults } from '@shared/schemas';
import { roundCodeForRace } from './resultsUtils';

/**
 * Sticky 23-round selector rail replacing the old dropdown.
 * Each round carries its winner's team colour, with prev/next arrows,
 * keyboard navigation, and a one-click jump straight to the full table.
 */
export function RoundSelectorRail({
  rounds,
  seasonResults,
  selectedRound,
  onSelectRound,
  onJumpToTable,
}: {
  rounds: Race[];
  seasonResults: SeasonRoundResults[] | undefined;
  selectedRound: number | null;
  onSelectRound: (round: number) => void;
  onJumpToTable: () => void;
}) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [selectedRound]);

  if (rounds.length === 0) return null;

  const idx = rounds.findIndex((r) => r.round === selectedRound);
  const prevRound = idx > 0 ? rounds[idx - 1]?.round ?? null : null;
  const nextRound = idx >= 0 && idx < rounds.length - 1 ? rounds[idx + 1]?.round ?? null : null;

  const winnerColorFor = (roundNum: number): string => {
    const entry = seasonResults?.find((r) => r.round === roundNum);
    return entry?.results?.[0]?.constructor.color ?? 'rgba(243,239,230,0.35)';
  };

  return (
    <nav
      aria-label="Classified rounds selector"
      className="sticky top-[72px] z-30 border-y border-white/10 bg-[#04060E]/92 backdrop-blur-md"
    >
      <div className="shell flex items-center gap-2 py-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => prevRound !== null && onSelectRound(prevRound)}
          disabled={prevRound === null}
          aria-label="Previous round"
          className="flex size-8 shrink-0 items-center justify-center rounded-[3px] border border-white/15 text-ash transition-colors hover:border-chalk hover:text-chalk disabled:opacity-30"
        >
          <ChevronLeft className="size-4" />
        </button>

        <div className="flex flex-1 items-center gap-1 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {rounds.map((race) => {
            const isActive = race.round === selectedRound;
            const color = winnerColorFor(race.round);
            return (
              <button
                key={race.round}
                ref={isActive ? activeRef : null}
                type="button"
                onClick={() => onSelectRound(race.round)}
                aria-current={isActive ? 'step' : undefined}
                title={`R${String(race.round).padStart(2, '0')} · ${race.name}`}
                className={`num flex shrink-0 items-center gap-1.5 rounded-[3px] border px-2 py-1 text-[10px] uppercase tracking-[0.08em] transition-colors ${
                  isActive
                    ? 'border-chalk bg-white/12 text-chalk font-semibold'
                    : 'border-transparent text-ash-dim hover:border-white/15 hover:text-ash'
                }`}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: color }}
                  aria-hidden
                />
                <span>{`R${String(race.round).padStart(2, '0')} ${roundCodeForRace(race)}`}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => nextRound !== null && onSelectRound(nextRound)}
          disabled={nextRound === null}
          aria-label="Next round"
          className="flex size-8 shrink-0 items-center justify-center rounded-[3px] border border-white/15 text-ash transition-colors hover:border-chalk hover:text-chalk disabled:opacity-30"
        >
          <ChevronRight className="size-4" />
        </button>

        <button
          type="button"
          onClick={onJumpToTable}
          className="num hidden shrink-0 items-center gap-1.5 rounded-[3px] border border-white/20 bg-white/[0.05] px-2.5 py-1.5 text-[10px] uppercase tracking-[0.12em] text-chalk transition-colors hover:border-chalk hover:bg-white/12 md:inline-flex"
        >
          Full table
          <ArrowDown className="size-3" />
        </button>
      </div>
    </nav>
  );
}
