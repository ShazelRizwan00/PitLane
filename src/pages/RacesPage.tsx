import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SEASON, useCalendar, useSeasonResults } from '@/api/hooks';
import { PageIntro } from '@/components/layout/PageIntro';
import { ActionButton, LoadingBlock, Panel, Segmented, StateBlock, Tag } from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { formatDate, formatTimeOnly } from '@/lib/format';

type Filter = 'all' | 'upcoming' | 'completed';

export function RacesPage() {
  const calendar = useCalendar();
  const seasonResults = useSeasonResults();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const rounds = calendar.data?.rounds ?? [];
  const classifiedRounds = useMemo(
    () => new Set((seasonResults.data?.rounds ?? []).map((round) => round.round)),
    [seasonResults.data]
  );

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
        description={`${rounds.length || 'The'} weekends of practice, qualifying, sprints and races — every completed round links straight to its classification.`}
        meta={
          <>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Rounds</p>
              <p className="num text-xl text-chalk">{rounds.length || '—'}</p>
            </div>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Completed</p>
              <p className="num text-xl text-chalk">{completedCount}</p>
            </div>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Sprint weekends</p>
              <p className="num text-xl text-chalk">{rounds.filter((race) => race.hasSprint).length}</p>
            </div>
          </>
        }
      />

      <div className="shell">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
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
          <label className="flex w-full max-w-xs items-center gap-3 border border-line px-3 py-2">
            <span className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Circuit, country…"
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

        <ol className="relative">
          {filtered.map((race, index) => {
            const isUpcoming = new Date(race.isoDateTime).getTime() > Date.now();
            return (
              <Reveal key={race.round} delay={Math.min(index * 0.015, 0.18)}>
                <li className="group relative grid gap-4 border-b border-line/70 py-6 sm:grid-cols-[64px_1fr_auto] sm:items-start">
                  <div className="flex items-center gap-3 sm:flex-col sm:items-start">
                    <span className="num text-[11px] uppercase tracking-[0.2em] text-ash-dim">
                      R{String(race.round).padStart(2, '0')}
                    </span>
                    <span
                      className={`inline-block h-[2px] w-8 ${isUpcoming ? 'bg-line-bright' : 'bg-accent'}`}
                      aria-hidden
                    />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-baseline gap-3">
                      <h2 className="display-sm text-[1.35rem] text-chalk">{race.name}</h2>
                      {race.hasSprint ? <Tag color="#ffb454">Sprint</Tag> : null}
                      {isUpcoming ? <Tag tone="muted">Upcoming</Tag> : <Tag tone="live">Classified</Tag>}
                    </div>
                    <p className="mt-2 text-[12.5px] text-ash">
                      {race.circuit.name} · {race.circuit.locality}, {race.circuit.country}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
                      {race.sessions.map((session) => (
                        <span key={`${race.round}-${session.name}`} className="num text-[10px] uppercase tracking-[0.14em] text-ash-dim">
                          {session.name} · {formatDate(session.isoDateTime)} {formatTimeOnly(session.isoDateTime)}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:flex-col sm:items-end">
                    <div className="text-right">
                      <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Race</p>
                      <p className="num text-[12.5px] text-chalk">{formatDate(race.date)}</p>
                      <p className="num text-[11px] text-ash-dim">{formatTimeOnly(race.isoDateTime)} UTC</p>
                    </div>
                    {classifiedRounds.has(race.round) ? (
                      <Link
                        to={`/results?round=${race.round}`}
                        className="num inline-flex items-center gap-2 border border-line px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] text-ash transition-colors group-hover:border-accent group-hover:text-accent"
                      >
                        Classification →
                      </Link>
                    ) : (
                      <span className="num border border-line/60 px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] text-ash-dim">
                        Awaiting result
                      </span>
                    )}
                  </div>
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
