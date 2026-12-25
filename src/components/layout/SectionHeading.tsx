import type { ReactNode } from 'react';

/**
 * Quiet editorial section header with a single structural hairline.
 * Keeps `index` optional/backward-compatible for secondary pages without
 * rendering decorative 01/02/03 badges or crimson underlines.
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  index?: string;
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="relative mb-10 border-b border-line pb-5">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="eyebrow text-ash">{eyebrow}</p>
          <h2 className="display-cut mt-2 max-w-[24ch] text-[clamp(2rem,4.4vw,3.5rem)] text-chalk">
            {title}
          </h2>
          {description ? (
            <p className="mt-2.5 max-w-[58ch] text-[14px] leading-relaxed text-ash">{description}</p>
          ) : null}
        </div>
        {action}
      </div>
    </div>
  );
}
