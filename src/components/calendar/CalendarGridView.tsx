import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronDown, Globe, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Race, SeasonRoundResults } from '@shared/schemas';
import { SEASON } from '@/api/hooks';
import { ActionButton, LoadingBlock, Panel, Segmented, StateBlock, Tag } from '@/components/ui/kit';
import { formatInTimeMode, getRoundPodium, type TimeMode } from './calendarUtils';

type GridFilter = 'all' | 'sprints' | 'upcoming' | 'completed';

function useRaceCountdown(iso: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [iso]);
  if (!iso) return null;
  const diff = new Date(iso).getTime() - now;
  if (Number.isNaN(diff) || diff <= 0) return null;
  return {
    days: String(Math.floor(diff / 86_400_000)).padStart(2, '0'),
    hours: String(Math.floor((diff % 86_400_000) / 3_600_000)).padStart(2, '0'),
    minutes: String(Math.floor((diff % 3_600_000) / 60_000)).padStart(2, '0'),
    seconds: String(Math.floor((diff % 60_000) / 1_000)).padStart(2, '0'),
  };
}

/**
 * Scene 5 — Grid View.
 * Full-width Final Cut wall of all rounds with search, smart filters
 * (hides empty "Upcoming" when season is complete), Track/Local/UTC switcher,
 * real winner badges (replacing "Classified"), and expandable session timetable.
 */
export function CalendarGridView({
  rounds,
  seasonResults,
  isLoading,
  isError,
  onRetry,
  timeMode,
  onTimeModeChange,
  canOpenTour,
  onOpenTour,
}: {
  rounds: Race[];
  seasonResults: SeasonRoundResults[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  timeMode: TimeMode;
  onTimeModeChange: (mode: TimeMode) => void;
  canOpenTour: boolean;
  onOpenTour: () => void;
}) {
  const reduce = useReducedMotion();
  const [filter, setFilter] = useState<GridFilter>('all');
  const [query, setQuery] = useState('');
  const [expandedRound, setExpandedRound] = useState<number | null>(null);

  const nowMs = Date.now();
  const upcomingRounds = useMemo(
    () =>
      rounds
        .filter((r) => new Date(r.isoDateTime).getTime() > nowMs)
        .sort((a, b) => a.isoDateTime.localeCompare(b.isoDateTime)),
    [rounds, nowMs]
  );
  const seasonComplete = rounds.length > 0 && upcomingRounds.length === 0;
  const nextRace = upcomingRounds[0];
  const countdown = useRaceCountdown(nextRace?.isoDateTime);

  const sprintCount = useMemo(() => rounds.filter((r) => r.hasSprint).length, [rounds]);
  const completedCount = useMemo(
    () => rounds.filter((r) => getRoundPodium(r.round, seasonResults) !== null || r.isCompleted).length,
    [rounds, seasonResults]
  );

  // If season completes while user had 'upcoming' active, fall back cleanly to 'all'.
  const activeFilter: GridFilter = filter === 'upcoming' && seasonComplete ? 'all' : filter;

  const filterOptions = useMemo(() => {
    const base: { value: GridFilter; label: string }[] = [
      { value: 'all', label: `All rounds (${rounds.length})` },
      { value: 'sprints', label: `Sprints (${sprintCount})` },
    ];
    if (!seasonComplete && upcomingRounds.length > 0) {
      base.push({ value: 'upcoming', label: `Upcoming (${upcomingRounds.length})` });
      base.push({ value: 'completed', label: `Completed (${completedCount})` });
    }
    return base;
  }, [rounds.length, sprintCount, seasonComplete, upcomingRounds.length, completedCount]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rounds.filter((race) => {
      const isUpcoming = new Date(race.isoDateTime).getTime() > nowMs;
      if (activeFilter === 'sprints' && !race.hasSprint) return false;
      if (activeFilter === 'upcoming' && !isUpcoming) return false;
      if (activeFilter === 'completed' && isUpcoming) return false;
      if (term.length === 0) return true;
      const podium = getRoundPodium(race.round, seasonResults);
      return [
        race.name,
        race.circuit.name,
        race.circuit.locality,
        race.circuit.country,
        podium?.winner.fullName ?? '',
        podium?.winner.teamName ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [rounds, activeFilter, query, seasonResults, nowMs]);

  return (
    <div id="scene-grid" className="min-h-screen bg-[#04060E] pb-24 pt-24 text-chalk">
      <div className="shell space-y-10">
        {/* Header Lockup — balanced 2-line display heading so "round" is never stranded */}
        <header className="flex flex-col gap-8 border-b border-white/10 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-4">
            <p className="num text-[11px] uppercase tracking-[0.22em] text-ash-dim">
              {SEASON} FIA Formula One World Championship · Grid view
            </p>
            <h1
              className="font-display text-[clamp(2.6rem,6vw,5.2rem)] font-extrabold uppercase leading-[0.94] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%', textWrap: 'balance' }}
            >
              The calendar,
              <br />
              round by round
            </h1>
            <p className="max-w-[54ch] text-[14px] text-ash">
              Every weekend across the season — click any round to inspect its full session timetable in track time, your local time, or UTC.
            </p>
          </div>

          <div className="flex flex-col items-start gap-4 lg:items-end">
            <div className="num flex flex-wrap items-baseline gap-6">
              <div>
                <p className="text-[10px] uppercase tracking-[0.16em] text-ash-dim">Rounds</p>
                <p className="text-[2rem] font-bold leading-none text-chalk">{rounds.length || '—'}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.16em] text-ash-dim">Completed</p>
                <p className="text-[2rem] font-bold leading-none text-chalk">{completedCount}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.16em] text-ash-dim">Sprints</p>
                <p className="text-[2rem] font-bold leading-none text-gold">{sprintCount}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                ariaLabel="Time zone display mode"
                value={timeMode}
                onChange={onTimeModeChange}
                options={[
                  { value: 'track', label: 'Track time' },
                  { value: 'local', label: 'Local' },
                  { value: 'utc', label: 'UTC' },
                ]}
              />

              {canOpenTour ? (
                <button
                  type="button"
                  onClick={onOpenTour}
                  className="num inline-flex items-center gap-2 rounded-[4px] border border-white/20 bg-white/[0.06] px-3.5 py-2 text-[11px] uppercase tracking-[0.12em] text-chalk transition-colors hover:border-chalk hover:bg-white/[0.12]"
                >
                  <Globe className="size-3.5" />
                  World Tour Globe
                </button>
              ) : null}
            </div>
          </div>
        </header>

        {/* Next Grand Prix Countdown (ONLY shown when season is not complete) */}
        {nextRace ? (
          <div className="flex flex-col justify-between gap-6 border border-white/12 border-l-2 border-l-accent bg-white/[0.025] p-6 lg:flex-row lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Tag tone="live">Next Grand Prix</Tag>
                <span className="num text-[11px] text-gold">
                  Round {String(nextRace.round).padStart(2, '0')}
                </span>
                {nextRace.hasSprint ? <Tag tone="gold">Sprint weekend</Tag> : null}
              </div>
              <h2 className="display mt-2.5 text-[clamp(1.6rem,3vw,2.3rem)] text-chalk">
                {nextRace.name}
              </h2>
              <p className="mt-1 text-[13px] text-ash">
                {nextRace.circuit.name} — {nextRace.circuit.locality}, {nextRace.circuit.country}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              {countdown ? (
                <div className="flex items-baseline gap-3 border-r border-white/12 pr-6">
                  {[
                    [countdown.days, 'd'],
                    [countdown.hours, 'h'],
                    [countdown.minutes, 'm'],
                    [countdown.seconds, 's'],
                  ].map(([val, unit]) => (
                    <span key={unit} className="num text-2xl font-medium text-chalk">
                      {val}
                      <span className="ml-0.5 text-[11px] text-ash-dim">{unit}</span>
                    </span>
                  ))}
                </div>
              ) : null}

              <Link
                to={`/predictions?round=${nextRace.round}`}
                className="inline-flex items-center gap-1.5 rounded-[4px] bg-accent px-4 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-accent-deep"
              >
                AI Race Forecast
                <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
          </div>
        ) : null}

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <Segmented
            ariaLabel="Calendar filter"
            value={activeFilter}
            onChange={setFilter}
            options={filterOptions}
          />
          <label className="flex w-full max-w-xs items-center gap-2.5 rounded-[4px] border border-white/12 bg-white/[0.03] px-3 py-2">
            <Search className="size-3.5 text-ash-dim" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search circuit, country, winner…"
              className="w-full bg-transparent text-[12.5px] text-chalk outline-none placeholder:text-ash-dim"
            />
          </label>
        </div>

        {isLoading ? <LoadingBlock label="Loading calendar" rows={8} /> : null}
        {isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Calendar unavailable"
              message="The API could not reach the classification service. Cached rounds may still render after a retry."
              action={<ActionButton onClick={onRetry}>Retry calendar</ActionButton>}
            />
          </Panel>
        ) : null}

        {/* All Rounds Timing List */}
        {!isLoading && !isError ? (
          <ol className="divide-y divide-white/[0.08] border-y border-white/12">
            {filtered.map((race) => {
              const isUpcoming = new Date(race.isoDateTime).getTime() > nowMs;
              const isExpanded = expandedRound === race.round;
              const podium = getRoundPodium(race.round, seasonResults);
              const accent = podium?.winner.teamColor ?? 'rgba(243,239,230,0.18)';
              const formatted = formatInTimeMode(race.isoDateTime, race.circuit.id, timeMode);

              return (
                <li key={race.round} className="group">
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedRound(isExpanded ? null : race.round)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedRound(isExpanded ? null : race.round);
                      }
                    }}
                    className="flex cursor-pointer flex-col gap-4 px-2 py-5 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-4 sm:items-center">
                      <span
                        className="mt-1 h-9 w-[3px] shrink-0 rounded-full sm:mt-0"
                        style={{ backgroundColor: accent }}
                        aria-hidden
                      />
                      <span className="num w-9 shrink-0 pt-0.5 text-[12px] font-medium text-ash-dim sm:pt-0">
                        R{String(race.round).padStart(2, '0')}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="font-display text-[clamp(1.15rem,2vw,1.45rem)] font-bold tracking-[-0.02em] text-chalk">
                            {race.name}
                          </h2>
                          {race.hasSprint ? <Tag tone="gold">Sprint</Tag> : null}
                          {isUpcoming ? <Tag tone="muted">Upcoming</Tag> : null}
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-ash">
                          {race.circuit.name} · {race.circuit.locality}, {race.circuit.country}
                        </p>
                        {podium ? (
                          <div className="num mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px]">
                            <span className="inline-flex items-center gap-1.5 text-chalk">
                              <span
                                className="inline-block size-2 rounded-full"
                                style={{ backgroundColor: podium.winner.teamColor }}
                                aria-hidden
                              />
                              <span className="text-ash-dim">Winner:</span>
                              <strong className="font-semibold">{podium.winner.shortName}</strong>
                              <span className="text-ash-dim">({podium.winner.teamName})</span>
                            </span>
                            {podium.podium.length > 1 ? (
                              <span className="text-[11px] text-ash-dim">
                                P2 {podium.podium[1]?.code}
                                {podium.podium[2] ? ` · P3 ${podium.podium[2].code}` : ''}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 pl-16 sm:justify-end sm:pl-0">
                      <div className="text-left sm:text-right">
                        <p className="num text-[12.5px] font-medium text-chalk">{formatted.date}</p>
                        <p className="num text-[11px] text-ash-dim">
                          {formatted.time} {formatted.zoneLabel}
                        </p>
                      </div>

                      {podium ? (
                        <Link
                          to={`/results?round=${race.round}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-white/15 px-3 py-1.5 text-[11.5px] font-medium text-ash transition-colors hover:border-chalk hover:text-chalk"
                        >
                          Result
                          <ArrowUpRight className="size-3" />
                        </Link>
                      ) : (
                        <Link
                          to={`/predictions?round=${race.round}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-white/15 px-3 py-1.5 text-[11.5px] font-medium text-ash transition-colors hover:border-cyan hover:text-cyan"
                        >
                          Forecast
                          <ArrowUpRight className="size-3" />
                        </Link>
                      )}

                      <ChevronDown
                        className={`size-4 text-ash-dim transition-transform duration-200 ${
                          isExpanded ? 'rotate-180 text-chalk' : ''
                        }`}
                      />
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {isExpanded ? (
                      <motion.div
                        initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden bg-white/[0.025]"
                      >
                        <div className="grid gap-3 border-t border-white/[0.08] px-4 py-4 sm:grid-cols-3 lg:grid-cols-5">
                          {race.sessions.map((session) => {
                            const sf = formatInTimeMode(
                              session.isoDateTime,
                              race.circuit.id,
                              timeMode
                            );
                            return (
                              <div
                                key={`${race.round}-${session.name}`}
                                className="rounded-[3px] border border-white/10 bg-[#04060E] px-3 py-2.5"
                              >
                                <p className="num text-[10.5px] uppercase tracking-[0.12em] text-gold">
                                  {session.name}
                                </p>
                                <p className="num mt-1 text-[12px] text-chalk">{sf.date}</p>
                                <p className="num text-[11px] text-ash-dim">
                                  {sf.time} {sf.zoneLabel}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </li>
              );
            })}
          </ol>
        ) : null}

        {filtered.length === 0 && !isLoading && !isError ? (
          <Panel className="mt-6">
            <StateBlock
              title="No rounds match"
              message="Nothing in the calendar matches those filters. Clear the search or switch the filter."
              action={
                <ActionButton
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                >
                  Reset filters
                </ActionButton>
              }
            />
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
