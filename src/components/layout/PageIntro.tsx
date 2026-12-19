import type { ReactNode } from 'react';
import { Reveal, Words } from '@/motion/Reveal';

export function PageIntro({
  eyebrow,
  title,
  description,
  meta,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  meta?: ReactNode;
}) {
  return (
    <header className="relative overflow-hidden border-b border-line pb-10 pt-28 sm:pt-32">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(48%_75%_at_22%_0%,rgba(255,30,50,0.07),transparent_70%)]"
        aria-hidden
      />
      <div className="shell relative">
        <Reveal>
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-3 w-[2px] bg-accent" aria-hidden />
            <p className="eyebrow text-ash">{eyebrow}</p>
          </div>
        </Reveal>
        <h1 className="display mt-3.5 max-w-[20ch] text-[clamp(2.2rem,5.2vw,4.3rem)] leading-[0.94] text-chalk">
          <Words text={title} />
        </h1>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          {description ? (
            <Reveal delay={0.08}>
              <p className="max-w-xl text-[14px] leading-relaxed text-ash">{description}</p>
            </Reveal>
          ) : (
            <span />
          )}
          {meta ? (
            <div className="flex flex-wrap items-center gap-6 border-l border-line pl-5">{meta}</div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
