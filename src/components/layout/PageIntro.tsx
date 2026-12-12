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
    <header className="shell pb-10 pt-28 sm:pt-32">
      <Reveal>
        <p className="eyebrow">{eyebrow}</p>
      </Reveal>
      <h1 className="display mt-5 max-w-[22ch] text-[clamp(2.4rem,6vw,5rem)] leading-[0.86] text-chalk">
        <Words text={title} />
      </h1>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
        {description ? (
          <Reveal delay={0.1}>
            <p className="max-w-xl text-[13px] leading-relaxed text-ash">{description}</p>
          </Reveal>
        ) : (
          <span />
        )}
        {meta ? <div className="flex flex-wrap items-center gap-6">{meta}</div> : null}
      </div>
    </header>
  );
}
