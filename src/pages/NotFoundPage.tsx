import { Link } from 'react-router-dom';
import { Panel, StateBlock } from '@/components/ui/kit';
import { Reveal, Words } from '@/motion/Reveal';

export function NotFoundPage() {
  return (
    <div className="shell flex min-h-[70vh] flex-col justify-center py-32">
      <Reveal>
        <p className="eyebrow text-gold">404 · Off track</p>
      </Reveal>
      <h1 className="display mt-5 max-w-[16ch] text-[clamp(2.6rem,7vw,5.6rem)] text-chalk">
        <Words text="This line has no racing surface" />
      </h1>
      <Panel className="mt-10 max-w-xl">
        <StateBlock
          title="Nothing here"
          message="The page you asked for does not exist. The AI command center, timing screen, calendar and championship tables are all one click away."
          action={
            <Link
              to="/"
              className="num inline-flex items-center gap-2 bg-gold px-4 py-2 text-[11px] font-medium uppercase tracking-[0.2em] text-ink transition-colors hover:bg-[#f0d391]"
            >
              Back to the showroom →
            </Link>
          }
        />
      </Panel>
    </div>
  );
}
