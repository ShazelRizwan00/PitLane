import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SEASON, useCalendar, useRaceResults, useSeasonResults } from '@/api/hooks';
import { PageIntro } from '@/components/layout/PageIntro';
import { DeltaChip } from '@/components/ui/BroadcastWidgets';
import { SelectMenu, type SelectOption } from '@/components/ui/SelectMenu';
import { ActionButton, LoadingBlock, Metric, Panel, PanelHead, StateBlock, Tag, TeamChip } from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { formatDateTime, formatPoints } from '@/lib/format';
import { isDnf } from '@shared/stats';

export function ResultsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const calendar = useCalendar();
  const seasonResults = useSeasonResults();
  const rounds = calendar.data?.rounds ?? [];

  const completedRounds = useMemo(() => {
    const classified = new Set((seasonResults.data?.rounds ?? []).map((round) => round.round));
    return rounds
      .filter((race) => classified.has(race.round) || race.hasResults)
      .sort((a, b) => b.round - a.round);
  }, [rounds, seasonResults.data]);

  const requestedRound = Number(searchParams.get('round'));
  const selectedRound = Number.isFinite(requestedRound) && requestedRound > 0
    ? requestedRound
    : completedRounds[0]?.round ?? null;

  const roundOptions = useMemo<SelectOption[]>(
    () =>
      completedRounds.map((round) => ({
        value: String(round.round),
        label: round.name,
        sublabel: `${round.circuit.locality}, ${round.circuit.country}`,
        badge: `R${String(round.round).padStart(2, '0')}`,
      })),
    [completedRounds]
  );

  const results = useRaceResults(SEASON, selectedRound);
  const race = results.data?.race;
  const rows = results.data?.results ?? [];
  const winner = rows[0];

  const summary = useMemo(() => {
    const fastest = rows.find((row) => row.fastestLapRank === 1);
    const biggestGain = [...rows].sort((a, b) => b.positionsGained - a.positionsGained)[0];
    const dnfs = rows.filter((row) => isDnf(row.status)).length;
    return { fastest, biggestGain, dnfs };
  }, [rows]);

  return (
    <div className="pb-24">
      <PageIntro
        eyebrow={`${SEASON} Grand Prix Classification`}
        title="Every finisher, every gap"
        description="Official FIA race classification with grid position, laps completed, fastest lap, and points."
        meta={
          <>
            <div>
              <p className="text-[11px] text-ash-dim">Classified rounds</p>
              <p className="num text-xl font-medium text-chalk">{completedRounds.length}</p>
            </div>
            <div>
              <p className="text-[11px] text-ash-dim">Selected</p>
              <p className="num text-xl font-medium text-gold">
                {selectedRound ? `R${String(selectedRound).padStart(2, '0')}` : '—'}
              </p>
            </div>
          </>
        }
      />

      <div className="shell space-y-6 pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <div className="flex w-full items-center gap-3 sm:w-auto">
            <span className="text-[12px] text-ash-dim">Round</span>
            <SelectMenu
              value={selectedRound ? String(selectedRound) : ''}
              options={roundOptions}
              onChange={(val) => setSearchParams({ round: val })}
              placeholder="No results yet"
              searchable
              ariaLabel="Select a classified round"
              className="w-full sm:w-[320px]"
            />
          </div>

          <div className="flex items-center gap-3">
            {results.data?.meta.stale ? <Tag tone="muted">Served stale</Tag> : null}
            {race?.hasSprint ? <Tag tone="gold">Sprint weekend</Tag> : null}
            {race ? <Tag tone="muted">{formatDateTime(race.isoDateTime)} UTC</Tag> : null}
          </div>
        </div>

        {results.isLoading ? <LoadingBlock label="Loading classification" rows={8} /> : null}
        {results.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Classification unavailable"
              message={results.error instanceof Error ? results.error.message : 'The API could not load this round.'}
              action={<ActionButton onClick={() => void results.refetch()}>Retry</ActionButton>}
            />
          </Panel>
        ) : null}

        {race && winner ? (
          <>
            <Reveal>
              <Panel className="overflow-hidden">
                <div className="grid gap-0 sm:grid-cols-[1.3fr_1fr]">
                  <div className="border-b border-line p-6 sm:border-b-0 sm:border-r">
                    <p className="text-[12px] font-medium text-gold">Grand Prix Winner</p>
                    <p className="display mt-2.5 text-[clamp(1.8rem,4vw,2.9rem)] text-chalk">{winner.driver.fullName}</p>
                    <div className="mt-4 flex flex-wrap items-center gap-5">
                      <TeamChip color={winner.constructor.color} label={winner.constructor.name} />
                      <span className="num text-[12px] text-ash-dim">
                        {winner.timeFormatted ?? winner.status}
                      </span>
                      <span className="num text-[12px] text-ash-dim">
                        Started P{winner.grid || 'PL'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-5 p-6">
                    <Metric label="Pole to win" value={winner.grid === 1 ? 'YES' : `P${winner.grid}`} hint="Starting grid" />
                    <Metric label="Fastest lap" value={summary.fastest?.fastestLapTime ?? '—'} hint={summary.fastest?.driver.code ?? 'n/a'} />
                    <Metric label="Biggest gain" value={`+${summary.biggestGain?.positionsGained ?? 0}`} hint={summary.biggestGain?.driver.code ?? 'n/a'} />
                    <Metric label="Retirements" value={summary.dnfs} hint="Non-finishers" />
                  </div>
                </div>
              </Panel>
            </Reveal>

            <Panel>
              <PanelHead
                index={`R${String(race.round).padStart(2, '0')}`}
                title={race.name}
                meta={`${race.circuit.name}`}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse">
                  <thead>
                    <tr className="border-b border-line">
                      {['Pos', 'Driver', 'Team', 'Grid', 'Δ', 'Laps', 'Time / status', 'FL', 'Pts'].map((label, index) => (
                        <th
                          key={label}
                          className={`num px-3 py-2.5 text-[10px] uppercase tracking-[0.14em] text-ash-dim ${
                            index === 1 || index === 2 ? 'text-left' : 'text-right'
                          }`}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={`${row.position}-${row.driver.id}`} className="data-row border-b border-line/50">
                        <td className="num px-3 py-2.5 text-right text-chalk">{String(row.position).padStart(2, '0')}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="inline-block h-4 w-[3px] rounded-full" style={{ backgroundColor: row.constructor.color }} aria-hidden />
                            <span className="text-[13px] font-medium text-chalk">{row.driver.fullName}</span>
                            <span className="num text-[10.5px] text-ash-dim">{row.driver.number ?? row.driver.code}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-ash">{row.constructor.shortName}</td>
                        <td className="num px-3 py-2.5 text-right text-[12px] text-ash">{row.grid || 'PL'}</td>
                        <td className="px-3 py-2.5 text-right">
                          <DeltaChip delta={row.positionsGained} />
                        </td>
                        <td className="num px-3 py-2.5 text-right text-[12px] text-ash">{row.laps}</td>
                        <td className="num px-3 py-2.5 text-right text-[12px] text-chalk">{row.timeFormatted ?? row.status}</td>
                        <td className="num px-3 py-2.5 text-right text-[11px]">
                          {row.fastestLapRank === 1 ? <span className="text-violet">{row.fastestLapTime}</span> : <span className="text-ash-dim">—</span>}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-[12px] font-medium text-chalk">{formatPoints(row.points)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </>
        ) : null}

        {!results.isLoading && !results.isError && !race ? (
          <Panel>
            <StateBlock
              title="No classification available"
              message="Pick another round, or come back once this Grand Prix has run."
            />
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
