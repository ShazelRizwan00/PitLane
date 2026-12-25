import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { PredictionTarget } from '@shared/prediction';
import type { Race } from '@shared/schemas';
import { formatDateTime } from '@/lib/format';

interface RoundTimelineSceneProps {
  rounds: Race[];
  selectedRound: Race | undefined;
  round: number | null;
  target: PredictionTarget;
  isLiveModel: boolean;
  wipeColor: string;
  wipeEpoch: number;
  loading: boolean;
  error: boolean;
  rerunning: boolean;
  rerunNotice: string | null;
  onSelectRound: (round: number) => void;
  onSelectTarget: (target: PredictionTarget) => void;
  onRerun: () => void;
}

/**
 * Scene 4 — Season Round Selector with auto-scroll, sprint weekend markers,
 * and a fast horizontal light wipe in the favourite's team colour on change.
 */
export function RoundTimelineScene({
  rounds,
  selectedRound,
  round,
  target,
  isLiveModel,
  wipeColor,
  wipeEpoch,
  loading,
  error,
  rerunning,
  rerunNotice,
  onSelectRound,
  onSelectTarget,
  onRerun,
}: RoundTimelineSceneProps) {
  const reduce = useReducedMotion();
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      behavior: reduce ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [round, rounds.length, reduce]);

  return (
    <section
      aria-label="Season round selector"
      className="relative overflow-hidden border-y border-line bg-ink py-5"
    >
      {/* Fast horizontal wipe in the predicted winner's team colour when rounds change */}
      <AnimatePresence>
        {!reduce && wipeEpoch > 0 ? (
          <motion.div
            key={wipeEpoch}
            initial={{ x: '-100%', opacity: 0.9 }}
            animate={{ x: '110%', opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${wipeColor} 45%, #f3efe6 85%, transparent 100%)`,
            }}
            aria-hidden
          />
        ) : null}
      </AnimatePresence>

      <div className="shell min-w-0">
        {loading && rounds.length === 0 ? (
          <div className="h-14 animate-pulse bg-white/[0.02]" />
        ) : error && rounds.length === 0 ? (
          <p className="py-2 text-[13px] text-ash">Season calendar unavailable.</p>
        ) : (
          <div
            role="tablist"
            aria-label="Select Grand Prix round"
            className="scrollbar-hide flex items-stretch gap-2 overflow-x-auto pb-2"
          >
            {rounds.map((r) => {
              const active = r.round === round;
              return (
                <button
                  key={r.round}
                  ref={active ? activeRef : undefined}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  data-testid={`round-tab-${r.round}`}
                  onClick={() => onSelectRound(r.round)}
                  className={`shrink-0 border-b-2 px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-chalk bg-ink-raised text-chalk'
                      : 'border-transparent text-ash hover:border-line-bright hover:text-chalk'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`num text-[11px] font-medium ${active ? 'text-chalk' : 'text-ash-dim'}`}>
                      R{String(r.round).padStart(2, '0')}
                    </span>
                    {r.hasSprint ? (
                      <span
                        title="Sprint weekend"
                        className="num rounded-[2px] border border-line-bright px-1 text-[9px] font-medium text-chalk/85"
                      >
                        S
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 max-w-[128px] truncate text-[12.5px] font-medium">
                    {r.name.replace(/ Grand Prix$/i, '')}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-line/70 pt-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-ash">
            <div className="inline-flex items-center gap-1 border border-line p-0.5">
              {(['race', ...(isLiveModel ? [] : ['qualifying'])] as PredictionTarget[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onSelectTarget(t)}
                  className={`px-2.5 py-1 text-[11.5px] font-medium capitalize transition-colors ${
                    target === t ? 'bg-chalk text-ink' : 'text-ash hover:text-chalk'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {selectedRound ? (
              <span className="num text-[12px] text-ash-dim">
                {formatDateTime(selectedRound.isoDateTime)} UTC
                {selectedRound.hasSprint ? ' · Sprint weekend' : ''}
              </span>
            ) : null}
            {rerunNotice ? <span className="text-[12px] text-chalk">{rerunNotice}</span> : null}
          </div>

          <button
            type="button"
            onClick={onRerun}
            disabled={rerunning || !round}
            data-testid="rerun-inference"
            className="inline-flex items-center gap-2 rounded-[3px] border border-line-bright px-3.5 py-1.5 text-[12px] font-medium text-chalk transition-colors hover:border-chalk/60 disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${rerunning ? 'animate-spin' : ''}`} />
            {rerunning ? 'Running…' : 'Re-run inference'}
          </button>
        </div>
      </div>
    </section>
  );
}
