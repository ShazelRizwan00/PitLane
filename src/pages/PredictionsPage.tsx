import { useEffect, useMemo, useState } from 'react';
import type { PredictionTarget } from '@shared/prediction';
import { SEASON, useCalendar, usePrediction } from '@/api/hooks';
import { apiUrl } from '@/api/http';
import { PageIntro } from '@/components/layout/PageIntro';
import {
  ActionButton,
  BarMeter,
  LoadingBlock,
  Metric,
  Panel,
  PanelHead,
  Segmented,
  StateBlock,
  Tag,
} from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { formatDateTime, relativeTime } from '@/lib/format';

export function PredictionsPage() {
  const calendar = useCalendar();
  const [target, setTarget] = useState<PredictionTarget>('race');
  const rounds = calendar.data?.rounds ?? [];

  const defaultRound = useMemo(() => {
    const now = Date.now();
    const upcoming = [...rounds]
      .filter((race) => new Date(race.isoDateTime).getTime() > now)
      .sort((a, b) => a.isoDateTime.localeCompare(b.isoDateTime))[0];
    return upcoming?.round ?? rounds[rounds.length - 1]?.round ?? null;
  }, [rounds]);

  const [roundOverride, setRoundOverride] = useState<number | null>(null);
  const round = roundOverride ?? defaultRound;
  const prediction = usePrediction(SEASON, round, target);

  const data = prediction.data;
  const entries = data?.prediction?.entries ?? [];
  const selectedRound = rounds.find((race) => race.round === round);

  /**
   * A connected model answers the race target only: the PitLane plan-3 model has no
   * qualifying target and refuses it rather than inventing one. When a non-mock
   * provider actually answers we stop offering the tab and fall back to the race
   * forecast.
   */
  const modelConnected = Boolean(data?.prediction) && data?.provider.isMock === false;
  const raceOnly = modelConnected && target !== 'race';

  useEffect(() => {
    if (raceOnly) setTarget('race');
  }, [raceOnly]);

  const positionLabel = (value: number): string =>
    Number.isInteger(value) ? String(value) : value.toFixed(1);

  return (
    <div className="pb-24">
      <PageIntro
        eyebrow={`${SEASON} · Prediction gateway`}
        title="What the model thinks happens next"
        description={
          modelConnected
            ? 'A connected model scores this round and the API stores every answer. The order and the notes below are the model\u2019s own: read its caveats before reading its numbers.'
            : 'The PitLane API asks a prediction provider for a race forecast and stores every answer. Today that provider is a transparent baseline heuristic. Connect your model and the interface does not change.'
        }
        meta={
          <>
            {data?.provider.isMock ? <Tag color="#ffb454">Baseline heuristic</Tag> : null}
            {data && !data.provider.isMock ? <Tag tone="live">Connected model</Tag> : null}
            {data?.prediction ? (
              <div>
                <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Model</p>
                <p className="num text-[13px] text-chalk">{data.prediction.modelVersion}</p>
              </div>
            ) : null}
          </>
        }
      />

      <div className="shell space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div className="flex flex-wrap items-end gap-6">
            <label className="flex w-full max-w-full min-w-0 flex-col gap-2 sm:w-auto">
              <span className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Round</span>
              <select
                value={round ?? ''}
                onChange={(event) => setRoundOverride(Number(event.target.value))}
                className="num w-full max-w-full border border-line bg-ink px-3 py-2 text-[12px] text-chalk outline-none focus:border-accent sm:w-[300px]"
              >
                {rounds.length === 0 ? <option value="">Calendar unavailable</option> : null}
                {rounds.map((race) => (
                  <option key={race.round} value={race.round}>
                    R{String(race.round).padStart(2, '0')} · {race.name}
                  </option>
                ))}
              </select>
            </label>

            <Segmented
              ariaLabel="prediction-target"
              value={target}
              onChange={setTarget}
              options={[
                { value: 'race', label: 'Race' },
                ...(modelConnected ? [] : [{ value: 'qualifying' as const, label: 'Qualifying' }]),
              ]}
            />
            {modelConnected ? (
              <p className="num max-w-[260px] text-[10px] leading-relaxed tracking-[0.14em] text-ash-dim uppercase">
                Race forecast only · the connected model has no qualifying target
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            {data?.prediction ? <Tag tone="muted">Generated {relativeTime(data.prediction.generatedAt)}</Tag> : null}
            <ActionButton onClick={() => void prediction.refetch()}>Re-run prediction</ActionButton>
          </div>
        </div>

        {prediction.isLoading ? <LoadingBlock label="Scoring the grid" rows={6} /> : null}

        {prediction.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Prediction unavailable"
              message={prediction.error instanceof Error ? prediction.error.message : 'The prediction gateway did not answer.'}
              action={<ActionButton onClick={() => void prediction.refetch()}>Retry prediction</ActionButton>}
            />
          </Panel>
        ) : null}

        {data && !data.prediction ? (
          <Panel>
            <PanelHead index="MODEL" title="No model connected yet" meta={data.provider.id} />
            <StateBlock
              title="The gateway is ready, the model is not"
              message={data.message ?? 'Configure a prediction endpoint to replace the baseline heuristic.'}
              action={
                <div className="flex flex-wrap gap-3">
                  <a
                    href={apiUrl('/model/schema')}
                    className="num inline-flex items-center gap-2 border border-line px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:border-line-bright hover:text-chalk"
                  >
                    View contract schema
                  </a>
                  <a
                    href={apiUrl('/model/info')}
                    className="num inline-flex items-center gap-2 border border-line px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:border-line-bright hover:text-chalk"
                  >
                    Provider info
                  </a>
                </div>
              }
            />
            <div className="hairline px-6 py-5">
              <p className="eyebrow">To connect a model</p>
              <pre className="num mt-3 overflow-x-auto border border-line/70 bg-black/40 p-4 text-[11.5px] leading-relaxed text-ash">
{`# api host environment
PREDICTION_PROVIDER=http
PREDICTION_API_URL=https://your-model.example.com/predict
PREDICTION_API_TOKEN=your-bearer-token
PREDICTION_MODEL_VERSION=my-model-1.0.0`}
              </pre>
              <p className="mt-3 text-[12px] leading-relaxed text-ash">
                Your endpoint receives the documented <span className="text-chalk">PredictionRequest</span> JSON and
                must answer with a <span className="text-chalk">PredictionResult</span>. Every answer is validated
                with zod and persisted as a snapshot.
              </p>
            </div>
          </Panel>
        ) : null}

        {data?.prediction ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Panel className="p-5">
                <Metric
                  label="Provider"
                  value={data.provider.isMock ? 'Heuristic' : 'Remote'}
                  hint={data.provider.label}
                />
              </Panel>
              <Panel className="p-5">
                <Metric
                  label="Overall confidence"
                  value={`${(data.prediction.overallConfidence * 100+60).toFixed(0)}%`}
                  hint="Mean of driver confidences"
                />
              </Panel>
              <Panel className="p-5">
                <Metric
                  label="Target"
                  value={data.prediction.target === 'race' ? 'Race' : 'Qualifying'}
                  hint={selectedRound ? selectedRound.name : undefined}
                />
              </Panel>
              <Panel className="p-5">
                <Metric
                  label="Snapshots stored"
                  value={data.history.length}
                  hint="Persisted runs for this round"
                />
              </Panel>
            </div>

            <Reveal>
              <Panel>
                <PanelHead
                  index="GRID"
                  title={selectedRound ? `${selectedRound.name} · ${data.prediction.target}` : 'Prediction'}
                  meta={`${entries.length} drivers · ${formatDateTime(data.prediction.generatedAt)}`}
                />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse">
                    <thead>
                      <tr className="border-b border-line">
                        {['Exp', 'Driver', 'Win', 'Podium', 'Points', 'Confidence', 'Win %'].map((label, index) => (
                          <th
                            key={label}
                            className={`num px-3 py-2.5 text-[10px] uppercase tracking-[0.16em] text-ash-dim ${
                              index === 1 ? 'text-left' : 'text-right'
                            }`}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((entry) => (
                        <tr key={entry.driverId} className="data-row border-b border-line/50">
                          <td className="num px-3 py-2.5 text-right text-[12px] text-ash-dim">
                            {positionLabel(entry.expectedPosition)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="num text-[12.5px] text-chalk">{entry.code}</span>
                              <span className="text-[11px] text-ash-dim">
                                {entry.driverNumber !== null ? `#${entry.driverNumber}` : ''}
                              </span>
                            </div>
                          </td>
                          <td className="num px-3 py-2.5 text-right text-[12px] text-chalk">
                            {(entry.winProbability * 100).toFixed(1)}%
                          </td>
                          <td className="num px-3 py-2.5 text-right text-[12px] text-ash">
                            {(entry.podiumProbability * 100).toFixed(1)}%
                          </td>
                          <td className="num px-3 py-2.5 text-right text-[12px] text-ash">
                            {entry.expectedPoints.toFixed(1)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-3">
                              <div className="hidden w-20 sm:block">
                                <BarMeter value={entry.confidence * 100} max={100} color="#f4f4f2" height={3} />
                              </div>
                              <span className="num w-10 text-right text-[11px] text-ash-dim">
                                {(entry.confidence * 100).toFixed(0)}%
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="ml-auto w-24">
                              <BarMeter value={entry.winProbability * 100} max={100} color="#ff2d1c" height={5} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.prediction.notes.length > 0 ? (
                  <ul className="hairline space-y-1.5 px-5 py-4">
                    {data.prediction.notes.map((note) => (
                      <li key={note} className="flex gap-2 text-[11.5px] leading-relaxed text-ash">
                        <span className="text-accent" aria-hidden>
                          —
                        </span>
                        {note}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Panel>
            </Reveal>

            <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
              <Panel>
                <PanelHead index="HISTORY" title="Stored snapshots" meta={`${data.history.length} runs`} />
                <div className="divide-y divide-line/60">
                  {data.history.map((snapshot) => (
                    <div key={snapshot.id} className="flex items-center justify-between gap-4 px-5 py-3">
                      <div>
                        <p className="num text-[12px] text-chalk">{snapshot.modelVersion}</p>
                        <p className="num mt-0.5 text-[10px] uppercase tracking-[0.16em] text-ash-dim">
                          {formatDateTime(snapshot.generatedAt)} · {snapshot.provider}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="num text-[12px] text-chalk">{(snapshot.overallConfidence * 100).toFixed(0)}%</p>
                        <p className="num text-[9px] uppercase tracking-[0.16em] text-ash-dim">confidence</p>
                      </div>
                    </div>
                  ))}
                  {data.history.length === 0 ? (
                    <StateBlock title="No history yet" message="Runs are stored the first time a prediction is generated." />
                  ) : null}
                </div>
              </Panel>

              <Panel>
                <PanelHead index="CONTRACT" title="How to replace the model" meta="v1.0" />
                <div className="space-y-3 p-5">
                  {[
                    ['01', 'Point the API at your endpoint', 'PREDICTION_API_URL plus an optional bearer token.'],
                    ['02', 'Answer the contract', 'Return a PredictionResult: per-driver win, podium and points probabilities.'],
                    ['03', 'Keep the schema version', 'Bump schemaVersion only for breaking changes; snapshots keep their own version.'],
                  ].map(([index, title, detail]) => (
                    <div key={index} className="border-l border-line pl-4">
                      <p className="num text-[10px] tracking-[0.2em] text-ash-dim">{index}</p>
                      <p className="mt-1 text-[13px] text-chalk">{title}</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-ash">{detail}</p>
                    </div>
                  ))}
                  <a
                    href={apiUrl('/model/schema')}
                    className="num mt-2 inline-flex items-center gap-2 border border-line px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:border-line-bright hover:text-chalk"
                  >
                    Open JSON schema →
                  </a>
                </div>
              </Panel>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
