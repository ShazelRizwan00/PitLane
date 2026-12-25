import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PredictionApiResponse } from '@shared/prediction';
import { apiUrl } from '@/api/http';
import { formatDateTime } from '@/lib/format';
import type { ProviderStatusKind } from './pitWallUtils';

interface UnderHoodSceneProps {
  data: PredictionApiResponse;
  statusInfo: { kind: ProviderStatusKind; label: string };
  afterRace: boolean;
  round: number | null;
}

/**
 * Scene 7 — Collapsed "Under the hood" technical drawer with separated real
 * vs mock snapshot history, leakage audit note, gateway contract, and schema.
 */
export function UnderHoodScene({ data, statusInfo, afterRace, round }: UnderHoodSceneProps) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [showMock, setShowMock] = useState(false);
  const pred = data.prediction;

  const realHistory = useMemo(
    () => data.history.filter((s) => !s.isMock),
    [data.history]
  );
  const mockHistory = useMemo(
    () => data.history.filter((s) => s.isMock),
    [data.history]
  );

  if (!pred) return null;

  return (
    <section aria-label="Under the hood technical details" className="border-t border-line bg-ink py-8">
      <div className="shell">
        <button
          type="button"
          aria-expanded={open}
          data-testid="under-hood-toggle"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-4 py-2 text-left transition-colors hover:text-chalk"
        >
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <ChevronRight
              className={`size-4 text-ash-dim transition-transform duration-200 ${
                open ? 'rotate-90 text-chalk' : ''
              }`}
            />
            <span className="text-[14px] font-medium text-chalk">Under the hood</span>
            <span className="num text-[12px] text-ash-dim">
              {statusInfo.label} · {pred.modelVersion} · {realHistory.length} model{' '}
              {realHistory.length === 1 ? 'snapshot' : 'snapshots'}
            </span>
          </span>
          <span className="text-[12px] text-ash">{open ? 'Hide' : 'Expand'}</span>
        </button>

        <AnimatePresence initial={false}>
          {open ? (
            <motion.div
              initial={reduce ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-6 grid gap-10 border-t border-line/70 pt-8 lg:grid-cols-2">
                <div>
                  <p className="text-[13px] font-medium text-chalk">
                    Model snapshot history ({realHistory.length})
                  </p>
                  <div className="mt-3 divide-y divide-line/60 border-y border-line">
                    {realHistory.length > 0 ? (
                      realHistory.map((snapshot) => (
                        <div
                          key={snapshot.id}
                          className="flex items-center justify-between gap-4 py-3"
                        >
                          <div>
                            <p className="num text-[12.5px] font-medium text-chalk">
                              {snapshot.modelVersion}
                            </p>
                            <p className="num mt-0.5 text-[11.5px] text-ash-dim">
                              {formatDateTime(snapshot.generatedAt)} · {snapshot.provider}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="num text-[12.5px] font-medium text-chalk">
                              {(snapshot.overallConfidence * 100).toFixed(0)}%
                            </p>
                            <p className="text-[10.5px] text-ash-dim">raw conf</p>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="py-5 text-[13px] text-ash">
                        No trained-model snapshots stored for this round yet.
                      </p>
                    )}
                  </div>

                  {mockHistory.length > 0 ? (
                    <div className="mt-4">
                      <button
                        type="button"
                        aria-expanded={showMock}
                        data-testid="show-mock-history"
                        onClick={() => setShowMock((v) => !v)}
                        className="text-[12px] text-ash transition-colors hover:text-chalk"
                      >
                        {showMock
                          ? `Hide ${mockHistory.length} baseline heuristic runs`
                          : `Show ${mockHistory.length} baseline heuristic runs`}
                      </button>
                      {showMock ? (
                        <div className="mt-2 divide-y divide-line/50 border-y border-line/70">
                          {mockHistory.map((snapshot) => (
                            <div
                              key={snapshot.id}
                              className="flex items-center justify-between gap-4 py-2.5 text-ash-dim"
                            >
                              <div>
                                <p className="num text-[12px]">{snapshot.modelVersion}</p>
                                <p className="num text-[11px]">
                                  {formatDateTime(snapshot.generatedAt)} · mock
                                </p>
                              </div>
                              <span className="num text-[12px]">
                                {(snapshot.overallConfidence * 100).toFixed(0)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4 border-b border-line pb-5 text-[12.5px]">
                    <div>
                      <p className="text-ash-dim">Provider</p>
                      <p className="mt-1 text-chalk">{data.provider.label}</p>
                    </div>
                    <div>
                      <p className="text-ash-dim">Schema version</p>
                      <p className="num mt-1 text-chalk">v{pred.schemaVersion}</p>
                    </div>
                  </div>

                  {afterRace ? (
                    <div className="border-l-2 border-line-bright pl-4">
                      <p className="text-[12.5px] font-medium text-chalk">Input leakage audit</p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-ash">
                        The archived snapshot for Round {round ?? '—'} was generated after the race
                        before the server enforced a strict pre-round cutoff, so the archived request
                        payload included finished-race form, points, and wins (the model&apos;s own
                        notes below state it reads walk-forward tables rather than the request
                        championship snapshot). Future inference runs strictly exclude rounds{' '}
                        <span className="num text-chalk">≥ {round ?? 'N'}</span>.
                      </p>
                    </div>
                  ) : null}

                  {pred.notes.length > 0 ? (
                    <div>
                      <p className="text-[12px] text-ash-dim">Model notes</p>
                      <ul className="mt-2 space-y-1.5 text-[12.5px] leading-relaxed text-ash">
                        {pred.notes.map((note) => (
                          <li key={note} className="flex gap-2">
                            <span className="text-ash-dim" aria-hidden>—</span>
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div>
                    <p className="text-[13px] font-medium text-chalk">Inference gateway contract</p>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-ash">
                      Set <span className="num text-chalk">PREDICTION_API_URL</span> on the API host
                      and return a contract-valid <span className="num text-chalk">PredictionResult</span>{' '}
                      with per-driver win, podium, points, and raw confidence values. Force re-runs
                      always append a new row and never overwrite pre-race records.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <a
                        href={apiUrl('/model/schema')}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-line-bright px-3.5 py-1.5 text-[12px] font-medium text-chalk transition-colors hover:border-chalk/60"
                      >
                        Open JSON schema
                        <ArrowUpRight className="size-3.5" />
                      </a>
                      <a
                        href={apiUrl('/model/info')}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-line px-3.5 py-1.5 text-[12px] font-medium text-ash transition-colors hover:border-line-bright hover:text-chalk"
                      >
                        Provider info
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  );
}
