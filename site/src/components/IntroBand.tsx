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
            Most AI benchmarks measure what a model can solve. This index measures who you are actually working with:
            how a model thinks, reacts, and behaves on real tasks.
          </p>
          <p className="mt-3 text-[1.03125rem] leading-[1.58] text-ink-2">
            AI models are entities we have to interact with, and how a model feels and acts directly shapes how it
            pursues a task. You might want a warm, supportive model for a brainstorm so it builds on rough ideas
            instead of shutting them down with caution. For a security audit or architecture review, you want a more
            anxious, skeptical model that flags every failure mode before you ship.
          </p>
          <p className="mt-3 text-[1.03125rem] leading-[1.58] text-ink-2">
            Frontier capabilities are largely there now. Personality is what drives how a model applies those
            capabilities, and matching temperament to the job is becoming just as important as raw intelligence.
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
          <p className="mt-2.5 text-[0.875rem] leading-[1.5] text-ink-3">
            Just for fun, each model also wrote a visual prompt describing itself, rendered
            {gen ? ` by ${gen}` : ''}. Click any portrait to open its profile and flip the card.
          </p>
        </div>
      </div>
    </section>
  );
}
