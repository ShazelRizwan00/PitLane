import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronDown, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SEASON, useCalendar, useSeasonResults } from '@/api/hooks';
import { PageIntro } from '@/components/layout/PageIntro';
import { ActionButton, LoadingBlock, Panel, Segmented, StateBlock, Tag } from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { formatDate, formatTimeOnly } from '@/lib/format';

type Filter = 'all' | 'upcoming' | 'completed';

function useRaceCountdown(iso: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);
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

export function RacesPage() {
  const reduce = useReducedMotion();
  const calendar = useCalendar();
  const seasonResults = useSeasonResults();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [expandedRound, setExpandedRound] = useState<number | null>(null);

  const rounds = calendar.data?.rounds ?? [];
  const classifiedRounds = useMemo(
    () => new Set((seasonResults.data?.rounds ?? []).map((round) => round.round)),
    [seasonResults.data]
  );

  const nextRace = useMemo(() => {
    const now = Date.now();
    return [...rounds]
      .filter((r) => new Date(r.isoDateTime).getTime() > now)
      .sort((a, b) => a.isoDateTime.localeCompare(b.isoDateTime))[0];
  }, [rounds]);

  const countdown = useRaceCountdown(nextRace?.isoDateTime);

  const filtered = useMemo(() => {
    const now = Date.now();
    const term = query.trim().toLowerCase();
    return rounds.filter((race) => {
      const isUpcoming = new Date(race.isoDateTime).getTime() > now;
      if (filter === 'upcoming' && !isUpcoming) return false;
      if (filter === 'completed' && isUpcoming) return false;
      if (term.length === 0) return true;
      return [race.name, race.circuit.name, race.circuit.locality, race.circuit.country]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [rounds, filter, query]);

  const completedCount = rounds.filter((race) => classifiedRounds.has(race.round)).length;

  return (
    <div className="pb-24">
      <PageIntro
        eyebrow={`${SEASON} FIA Formula One World Championship`}
        title="The calendar, round by round"
        description={`${rounds.length || 'The'} weekends of practice, qualifying, sprints, and races — click any round to inspect its full session timetable.`}
        meta={
          <>
            <div>
              <p className="text-[11px] text-ash-dim">Rounds</p>
              <p className="num text-xl font-medium text-chalk">{rounds.length || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] text-ash-dim">Completed</p>
              <p className="num text-xl font-medium text-chalk">{completedCount}</p>
            </div>
            <div>
              <p className="text-[11px] text-ash-dim">Sprint weekends</p>
              <p className="num text-xl font-medium text-gold">{rounds.filter((race) => race.hasSprint).length}</p>
            </div>
          </>
        }
      />

      <div className="shell space-y-8 pt-8">
        {/* Next Grand Prix Feature Card */}
        {nextRace ? (
          <div className="surface-card flex flex-col justify-between gap-6 border-l-2 border-l-accent p-6 lg:flex-row lg:items-center">
            <div>
              <div className="flex items-center gap-2.5">
                <Tag tone="live">Next Grand Prix</Tag>
                <span className="num text-[11.5px] text-gold">Round {String(nextRace.round).padStart(2, '0')}</span>
                {nextRace.hasSprint ? <Tag tone="gold">Sprint weekend</Tag> : null}
              </div>
              <h2 className="display mt-2.5 text-[clamp(1.6rem,3vw,2.3rem)] text-chalk">{nextRace.name}</h2>
              <p className="mt-1 text-[13px] text-ash">
                {nextRace.circuit.name} — {nextRace.circuit.locality}, {nextRace.circuit.country}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              {countdown ? (
                <div className="flex items-baseline gap-3 border-r border-line pr-6">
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

        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <Segmented
            ariaLabel="calendar-filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All rounds' },
              { value: 'upcoming', label: 'Upcoming' },
              { value: 'completed', label: 'Completed' },
            ]}
          />
          <label className="flex w-full max-w-xs items-center gap-2.5 rounded-[4px] border border-line bg-ink-raised px-3 py-2">
            <Search className="size-3.5 text-ash-dim" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search circuit or country…"
              className="w-full bg-transparent text-[12.5px] text-chalk outline-none placeholder:text-ash-dim"
            />
          </label>
        </div>

        {calendar.isLoading ? <LoadingBlock label="Loading calendar" rows={8} /> : null}
        {calendar.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Calendar unavailable"
              message="The API could not reach the classification service. Cached rounds may still render after a retry."
              action={<ActionButton onClick={() => void calendar.refetch()}>Retry calendar</ActionButton>}
            />
          </Panel>
        ) : null}

        <ol className="divide-y divide-line/70 border-y border-line">
          {filtered.map((race, index) => {
            const isUpcoming = new Date(race.isoDateTime).getTime() > Date.now();
            const isExpanded = expandedRound === race.round;
            return (
              <Reveal key={race.round} delay={Math.min(index * 0.015, 0.16)}>
                <li className="group">
                  <div
                    onClick={() => setExpandedRound(isExpanded ? null : race.round)}
                    className="data-row flex cursor-pointer flex-wrap items-center justify-between gap-4 px-2 py-5 sm:flex-nowrap"
                  >
                    <div className="flex items-center gap-4">
                      <span className="num w-9 text-[12px] font-medium text-gold">
                        R{String(race.round).padStart(2, '0')}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="display-sm text-chalk">{race.name}</h2>
                          {race.hasSprint ? <Tag tone="gold">Sprint</Tag> : null}
                          {isUpcoming ? <Tag tone="muted">Upcoming</Tag> : <Tag tone="ai">Classified</Tag>}
                        </div>
                        <p className="mt-1 text-[12.5px] text-ash">
                          {race.circuit.name} — {race.circuit.locality}, {race.circuit.country}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="num text-[12.5px] font-medium text-chalk">{formatDate(race.date)}</p>
                        <p className="num text-[11px] text-ash-dim">{formatTimeOnly(race.isoDateTime)} UTC</p>
                      </div>
                      {classifiedRounds.has(race.round) ? (
                        <Link
                          to={`/results?round=${race.round}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-line px-3 py-1.5 text-[11.5px] font-medium text-ash transition-colors hover:border-accent hover:text-accent"
                        >
                          Result
                          <ArrowUpRight className="size-3" />
                        </Link>
                      ) : (
                        <Link
                          to={`/predictions?round=${race.round}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-line px-3 py-1.5 text-[11.5px] font-medium text-ash transition-colors hover:border-cyan hover:text-cyan"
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
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden bg-ink-raised/70"
                      >
                        <div className="grid gap-3 border-t border-line/60 px-4 py-4 sm:grid-cols-3 lg:grid-cols-5">
                          {race.sessions.map((session) => (
                            <div key={`${race.round}-${session.name}`} className="rounded-[3px] border border-line/70 bg-ink px-3 py-2.5">
                              <p className="text-[11px] font-medium text-gold">{session.name}</p>
                              <p className="num mt-1 text-[12px] text-chalk">{formatDate(session.isoDateTime)}</p>
                              <p className="num text-[11px] text-ash-dim">{formatTimeOnly(session.isoDateTime)} UTC</p>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </li>
              </Reveal>
            );
          })}
        </ol>

        {filtered.length === 0 && !calendar.isLoading ? (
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
