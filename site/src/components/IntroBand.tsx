/**
 * Framing intro band right under the sticky section nav: explains why behavioral personality matters
 * alongside capability benchmarks, summarizes the run scope from live data, and explains the self-portraits.
 */
import type { LeaderboardPayload } from '../types';
import { generatorName, useManifest } from '../utils/portraits';
import { Kicker } from './Hero';

export function IntroBand({ data }: { data: LeaderboardPayload }) {
  const manifest = useManifest();
  const meta = data.run_metadata;
  const totalScored = data.models.reduce(
    (sum, m) => sum + Object.values(m.axes).reduce((s, a) => s + a.n_samples, 0),
    0
  );
  const gen = manifest?.generator ? generatorName(manifest.generator) : null;

  return (
    <section
      aria-label="About this benchmark"
      className="rounded-[14px] bg-paper px-6 py-7 shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_24px_rgba(0,0,0,0.08)] sm:px-9 sm:py-8"
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0">
          <Kicker>Why personality matters</Kicker>
          <p className="mt-3 text-[1.1875rem] font-medium leading-[1.45] tracking-[-0.01em] text-ink">
            Most AI benchmarks measure capability: what a model can code, solve, or calculate. This index measures
            personality: how a model actually behaves when you work with it.
          </p>
          <p className="mt-3 text-[1.03125rem] leading-[1.58] text-ink-2">
            We talk to these systems, and they talk back. Whether a model pushes back on a flawed plan or rubber-stamps
            it, holds its ground under pressure or folds, complies cleanly or lectures, shapes how we use it over time
            and how that back-and-forth affects us. Recognizing each model as an entity with a distinct way of
            interacting with the world matters.
          </p>
          <p className="mt-3 text-[1.03125rem] leading-[1.58] text-ink-2">
            Choosing the right model for a job takes both capability and temperament. A model&rsquo;s disposition shapes
            how it approaches a problem and what it takes to deliver on your objectives, making personality another
            source of optimization at scale.
          </p>
        </div>

        <div className="min-w-0 rounded-[12px] bg-card-soft px-5 py-4">
          <dl className="grid grid-cols-3 gap-x-4 gap-y-2 border-b border-rule pb-4">
            <div>
              <dt className="text-[0.84375rem] text-ink-3">Models</dt>
              <dd className="num mt-0.5 text-[1.875rem] font-medium leading-none tracking-[-0.03em] text-ink">
                {data.models.length}
              </dd>
            </div>
            <div>
              <dt className="text-[0.84375rem] text-ink-3">Tasks</dt>
              <dd className="num mt-0.5 text-[1.875rem] font-medium leading-none tracking-[-0.03em] text-ink">
                {meta ? meta.probes_total : data.axes.length}
              </dd>
            </div>
            <div>
              <dt className="text-[0.84375rem] text-ink-3">Transcripts</dt>
              <dd className="num mt-0.5 text-[1.875rem] font-medium leading-none tracking-[-0.03em] text-ink">
                {totalScored > 0 ? totalScored.toLocaleString('en-US') : '–'}
              </dd>
            </div>
          </dl>
          <p className="mt-3.5 text-[0.9375rem] leading-[1.5] text-ink-2">
            Every model ran the same tasks with no system prompt, graded blind by {data.inter_judge_agreement.n_judges}{' '}
            cross-lab judges with same-lab judges excluded. Click any score to inspect the transcripts behind it.
          </p>
          <p className="mt-2.5 text-[0.9375rem] leading-[1.5] text-ink-2">
            Each portrait was painted{gen ? ` by ${gen}` : ''} from that model&rsquo;s own self-description. Click any
            portrait to open its profile and flip the card to read what it wrote.
          </p>
        </div>
      </div>
    </section>
  );
}
