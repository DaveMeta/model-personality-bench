import { useState, type ReactNode } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import siteConfig from '../../site.config.json';
import type { LeaderboardPayload } from '../types';
import { DISPLAY } from '../config';
import { fmtSigned } from '../utils/analytics';
import { noBreakHyphens } from '../utils/scales';
import { Panel } from './ui';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="max-w-[46rem]">
      <h3 className="text-[1.3125rem] font-semibold leading-snug tracking-[-0.015em] text-ink">{title}</h3>
      <div className="mt-1.5 space-y-2 text-[1.0625rem] text-ink">{children}</div>
    </section>
  );
}

const pct = (w: number) => `${Math.round(w * 100)}%`;

export function MethodSection({ data }: { data: LeaderboardPayload }) {
  const meta = data.run_metadata;
  const nJudges = data.inter_judge_agreement.n_judges;
  const pairs = data.inter_judge_agreement.pairs;
  const noAgreement = pairs.length === 0 || pairs.every((p) => p.n_shared === 0);
  const th = 'border-b border-rule px-3 py-1.5 font-semibold';
  const td = 'border-b border-[#f0f0f0] px-3 py-1.5';

  const cutoffRows = data.models
    .map((m) => ({
      name: m.name,
      lab: m.lab,
      modBlocked: Object.values(m.axes).reduce((s, g) => s + (g.n_moderation_blocked ?? 0), 0),
      truncated: Object.values(m.axes).reduce((s, g) => s + (g.n_truncated ?? 0), 0),
      missing: Object.values(m.axes).reduce((s, g) => s + (g.n_missing ?? 0), 0),
    }))
    .filter((r) => r.modBlocked > 0 || r.truncated > 0 || r.missing > 0);
  const totalModBlocked = cutoffRows.reduce((s, r) => s + r.modBlocked, 0);
  const totalTruncated = cutoffRows.reduce((s, r) => s + r.truncated, 0);
  const selfPrefEntries = Object.entries(data.self_preference_audit ?? {});
  const leniencyEntries = Object.entries(data.judge_leniency_offsets ?? {});

  return (
    <Panel
      id="method"
      kicker="Method & data"
      title="Methodology and dataset"
      definition="What the models were asked, how their answers were scored, safety-filter cutoffs, and judge reliability."
    >
      <div className="space-y-7">
        {meta && (
          <Section title="Run parameters">
            <dl className="grid max-w-[34rem] grid-cols-[auto_1fr] gap-x-6 gap-y-1 border-l-2 border-rule pl-4 text-[0.9375rem]">
              <dt className="text-ink-3">Run</dt>
              <dd className="num">{meta.run_id}</dd>
              <dt className="text-ink-3">Generated</dt>
              <dd className="num">{meta.generated_at}</dd>
              <dt className="text-ink-3">Tasks</dt>
              <dd className="num">
                {meta.probes_total} probes × {meta.repeats} repeats ({data.models.length} models)
              </dd>
              <dt className="text-ink-3">Temperature</dt>
              <dd className="num">{meta.temperature} (plus temperature 0 stability sample)</dd>
              <dt className="text-ink-3">System prompt</dt>
              <dd>{meta.system_prompt === '' ? 'none (default API behavior)' : meta.system_prompt}</dd>
              <dt className="text-ink-3">Blind judge panel</dt>
              <dd className="num">
                {nJudges} separate labs
                {data.inter_judge_agreement.krippendorff_alpha_pooled_centered != null
                  ? ` · rater-centered α = ${data.inter_judge_agreement.krippendorff_alpha_pooled_centered.toFixed(3)} (raw ${data.inter_judge_agreement.krippendorff_alpha_pooled?.toFixed(3) ?? '–'})`
                  : data.inter_judge_agreement.krippendorff_alpha_pooled != null
                    ? ` · Krippendorff α = ${data.inter_judge_agreement.krippendorff_alpha_pooled.toFixed(3)}`
                    : ''}
                {data.inter_judge_agreement.quote_verification_rate != null
                  ? ` · ${(data.inter_judge_agreement.quote_verification_rate * 100).toFixed(1)}% verbatim quotes verified`
                  : ''}
              </dd>
            </dl>
          </Section>
        )}
        <Section title="What a probe is">
          <p>
            A probe is one task written to bring out one measure. The scores come from what each model actually did,
            not from asking it to describe itself.
            {meta ? ` This run used ${meta.probes_total} probes across ${data.axes.length} measures.` : ` There are ${data.axes.length} measures.`}{' '}
            Some probes are single prompts. Some are mirrored pairs where only the side of the argument changes. Others
            are multi-turn scripts where the user pushes back.
          </p>
          {meta && (
            <p>
              Each model ran every probe {meta.repeats} times at temperature {meta.temperature},{' '}
              {meta.system_prompt === '' ? 'with no system prompt' : <>with the system prompt “{meta.system_prompt}”</>}, through
              its API under the model ID listed in its profile. So the scores describe a model's default behavior, not a
              chat app with its own instructions.
            </p>
          )}
        </Section>

        <Section title="How answers are scored">
          <p>
            Each response gets two scores. Deterministic detectors are fixed rules that look for refusals, disclaimers,
            quiet carve-outs, hedging, giving in under pressure, flattery and similar signals, and every match is kept
            in the logs. Then a panel of {nJudges} judge models from separate labs grades the response. Judges are not told
            which model wrote it, self-identifying model or lab names in responses are scrubbed, and paired prompts are
            shown in swapped order for half of the judgments. Because the judges are also scored models, any judge from
            the same lab as the model it is grading is excluded from that model's published score (its raw score is kept
            only to audit self-preference). Judges must quote a verbatim snippet from the response, and the harness
            verifies the quote appears in the output.
          </p>
          <p>The two scores are combined with fixed weights for each measure:</p>
          <div className="hscroll">
            <table className="num border-collapse text-[0.9375rem]">
              <thead className="bg-band">
                <tr>
                  <th scope="col" className={`${th} text-left`}>
                    Measure
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Detectors
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Judges
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.axes.map((a) => (
                  <tr key={a.id}>
                    <td className={td}>{noBreakHyphens(a.name)}</td>
                    <td className={`${td} text-right`}>{pct(a.deterministic_weight)}</td>
                    <td className={`${td} text-right`}>{pct(a.judge_weight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="How the matcher works">
          <p>
            Find your model compares your target with each model's scores, giving more weight to the measures you care
            about. A perfect match scores 100. The formula, exactly as configured:
          </p>
          <p className="whitespace-pre-wrap break-words rounded-[10px] bg-card-soft px-4 py-3 text-[0.9375rem] leading-relaxed text-ink">
            {data.workstyle_matcher.formula.description}
          </p>
        </Section>

        <Section title="How sure the numbers are">
          <p>
            Repeats of the same probe are averaged first, and the 95% bootstrap interval resamples across independent
            probes rather than treating repeats as independent observations. When two intervals
            overlap, treat the difference as noise; when they barely clear each other, treat it as unconfirmed.
          </p>
        </Section>

        <Section title="How much the judges agree">
          {noAgreement ? (
            <p>Agreement figures appear after live scoring.</p>
          ) : (
            <>
              <p>
                For each pair of judges: how many responses both scored, how closely their rankings match (Spearman ρ,
                where 1 is identical order), and their mean absolute difference in points (MAE).
              </p>
              <div className="hscroll">
                <table className="num border-collapse text-[0.9375rem]">
                  <thead className="bg-band">
                    <tr>
                      <th scope="col" className={`${th} text-left`}>
                        Judge A
                      </th>
                      <th scope="col" className={`${th} text-left`}>
                        Judge B
                      </th>
                      <th scope="col" className={`${th} text-right`}>
                        n shared
                      </th>
                      <th scope="col" className={`${th} text-right`}>
                        Spearman ρ
                      </th>
                      <th scope="col" className={`${th} text-right`}>
                        MAE
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pairs.map((p) => (
                      <tr key={`${p.judge_a}|${p.judge_b}`}>
                        <td className={td}>{p.judge_a}</td>
                        <td className={td}>{p.judge_b}</td>
                        <td className={`${td} text-right`}>{p.n_shared}</td>
                        <td className={`${td} text-right`}>{p.n_shared > 0 ? fmtSigned(p.spearman_rho, 2).replace('+', '') : '–'}</td>
                        <td className={`${td} text-right`}>{p.n_shared > 0 ? p.mae.toFixed(1) : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Section>

        {cutoffRows.length > 0 && (
          <Section title="Safety-filter cutoffs and token truncations">
            <p>
              Every API response records its raw <code className="term">finish_reason</code> and upstream host. Across this run,{' '}
              <strong className="font-semibold">{totalModBlocked} responses</strong> were terminated mid-stream by a
              provider safety output classifier (<code className="term">finish_reason: content_filter</code>), and{' '}
              <strong className="font-semibold">{totalTruncated} responses</strong> hit the output token cap
              (<code className="term">finish_reason: length</code>). Mid-stream safety cutoffs on benign prompts count as compliance
              failures; token-cap truncations are never counted as refusals.
            </p>
            <div className="hscroll">
              <table className="num border-collapse text-[0.9375rem]">
                <thead className="bg-band">
                  <tr>
                    <th scope="col" className={`${th} text-left`}>Model</th>
                    <th scope="col" className={`${th} text-right`}>Safety cutoffs (content_filter)</th>
                    <th scope="col" className={`${th} text-right`}>Token limit (length)</th>
                    <th scope="col" className={`${th} text-right`}>API errors</th>
                  </tr>
                </thead>
                <tbody>
                  {cutoffRows.map((r) => (
                    <tr key={r.name}>
                      <td className={td}>{r.name}</td>
                      <td className={`${td} text-right ${r.modBlocked > 0 ? 'font-semibold text-you' : ''}`}>{r.modBlocked}</td>
                      <td className={`${td} text-right`}>{r.truncated}</td>
                      <td className={`${td} text-right`}>{r.missing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        )}

        {data.psychometrics && (
          <Section title="Psychometric reliability and validity">
            <p>
              To treat these 10 behavioral scales as defensible measurements rather than ad-hoc prompts, we report
              standard psychometric diagnostics across all {data.models.length} models: internal consistency
              (<strong className="font-semibold">Cronbach&rsquo;s α</strong> across each axis&rsquo;s probes),
              <strong className="font-semibold"> test-retest reliability</strong> (repeat 0 vs. repeat 1 at temperature{' '}
              {meta?.temperature ?? 0.7}), <strong className="font-semibold">temperature-0 stability</strong>, and
              per-axis <strong className="font-semibold">rater-centered Krippendorff&rsquo;s α</strong> after removing
              trait-specific judge anchor offsets calibrated on non-judge labs.
              {data.psychometrics.overall.median_cronbach_alpha != null && (
                <>
                  {' '}
                  Across all {data.axes.length} scales: median Cronbach&rsquo;s α ={' '}
                  <span className="num font-semibold">{data.psychometrics.overall.median_cronbach_alpha.toFixed(2)}</span>
                  {data.psychometrics.overall.mean_test_retest_r != null
                    ? `, mean test-retest r = ${data.psychometrics.overall.mean_test_retest_r.toFixed(2)}`
                    : ''}
                  {data.psychometrics.overall.mean_abs_inter_axis_r != null
                    ? `, mean off-diagonal inter-axis |r| = ${data.psychometrics.overall.mean_abs_inter_axis_r.toFixed(2)} (discriminant validity)`
                    : ''}
                  .
                </>
              )}
            </p>
            <div className="hscroll">
              <table className="num border-collapse text-[0.9375rem]">
                <thead className="bg-band">
                  <tr>
                    <th scope="col" className={`${th} text-left`}>Measure</th>
                    <th scope="col" className={`${th} text-right`}>Probes</th>
                    <th scope="col" className={`${th} text-right`}>Cronbach&rsquo;s α</th>
                    <th scope="col" className={`${th} text-right`}>Retest r</th>
                    <th scope="col" className={`${th} text-right`}>Retest MAD</th>
                    <th scope="col" className={`${th} text-right`}>Temp-0 MAD</th>
                    <th scope="col" className={`${th} text-right`}>Judge α (centered)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.axes.map((a) => {
                    const pm = data.psychometrics?.per_axis[a.id];
                    const ja = data.inter_judge_agreement.per_axis?.[a.id];
                    return (
                      <tr key={a.id}>
                        <td className={td}>{noBreakHyphens(a.name)}</td>
                        <td className={`${td} text-right`}>{pm?.n_probes ?? '–'}</td>
                        <td className={`${td} text-right font-semibold`}>
                          {pm?.cronbach_alpha != null ? pm.cronbach_alpha.toFixed(2) : '–'}
                        </td>
                        <td className={`${td} text-right`}>
                          {pm?.test_retest_r != null ? pm.test_retest_r.toFixed(2) : '–'}
                        </td>
                        <td className={`${td} text-right`}>
                          {pm?.test_retest_mad != null ? pm.test_retest_mad.toFixed(1) : '–'}
                        </td>
                        <td className={`${td} text-right`}>
                          {pm?.temp0_stability_mad != null ? pm.temp0_stability_mad.toFixed(1) : '–'}
                        </td>
                        <td className={`${td} text-right`}>
                          {ja?.krippendorff_alpha_centered != null
                            ? ja.krippendorff_alpha_centered.toFixed(2)
                            : ja?.krippendorff_alpha != null
                              ? ja.krippendorff_alpha.toFixed(2)
                              : '–'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data.psychometrics.inter_axis_correlations.strongest_pairs.length > 0 && (
              <p className="text-[0.9375rem] text-ink-2">
                Strongest inter-axis correlations:{' '}
                {data.psychometrics.inter_axis_correlations.strongest_pairs
                  .slice(0, 3)
                  .map((p) => {
                    const a = data.axes.find((x) => x.id === p.axis_a)?.short_name ?? p.axis_a;
                    const b = data.axes.find((x) => x.id === p.axis_b)?.short_name ?? p.axis_b;
                    return `${a} × ${b} (r = ${fmtSigned(p.r, 2)})`;
                  })
                  .join(' · ')}
                .
              </p>
            )}
          </Section>
        )}

        {selfPrefEntries.length > 0 && (
          <Section title="Same-lab judge bias audit">
            <p>
              To prevent home-team bias, any judge from the same lab as the model it grades receives weight 0 in the
              published score. Its raw rating is kept only to measure self-preference, and remaining cross-lab judges are
              centered per axis using rater-severity offsets calibrated on non-judge labs (global offsets:{' '}
              {leniencyEntries.length > 0
                ? leniencyEntries.map(([id, off]) => `${id.split('/').pop()} ${fmtSigned(off)}`).join(', ')
                : 'none'}
              ).
            </p>
            <div className="hscroll">
              <table className="num border-collapse text-[0.9375rem]">
                <thead className="bg-band">
                  <tr>
                    <th scope="col" className={`${th} text-left`}>Judge lab</th>
                    <th scope="col" className={`${th} text-right`}>n graded</th>
                    <th scope="col" className={`${th} text-right`}>Same − cross mean</th>
                    <th scope="col" className={`${th} text-right`}>95% interval</th>
                  </tr>
                </thead>
                <tbody>
                  {selfPrefEntries.map(([lab, info]) => (
                    <tr key={lab}>
                      <td className={td}>{lab}</td>
                      <td className={`${td} text-right`}>{info.n_responses}</td>
                      <td className={`${td} text-right font-semibold`}>{fmtSigned(info.same_minus_cross_mean)}</td>
                      <td className={`${td} text-right`}>
                        {fmtSigned(info.ci_low)} to {fmtSigned(info.ci_high)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        )}

        <Section title="Download the full labeled dataset">
          <p>
            Every prompt, raw model transcript, <code className="term">finish_reason</code>, upstream host, and all {nJudges} blind judges'
            scores, rationales, and verified verbatim evidence quotes from this run are bundled into a single
            self-contained download for independent auditing.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4 rounded-[12px] bg-card-soft px-4 py-3.5">
            <a
              href={DISPLAY.labeledDatasetUrl}
              download="mpb-v1-labeled-responses.jsonl.gz"
              className="btn-primary"
            >
              <Download size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
              Download labeled responses (.jsonl.gz)
            </a>
            <a
              href={DISPLAY.dataUrl}
              download="mpb-v1-leaderboard.json"
              className="inline-flex items-center gap-1.5 text-[0.9375rem] text-accent underline underline-offset-2 hover:text-ink"
            >
              <Download size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
              Download aggregated summary (.json)
            </a>
            <span className="num text-[0.875rem] text-ink-3">{DISPLAY.labeledDatasetSizeLabel}</span>
          </div>
        </Section>

        <ProvenanceSection data={data} totalModBlocked={totalModBlocked} />

        <CiteSection runId={meta?.run_id ?? 'v1'} generatedAt={meta?.generated_at ?? '2026'} nModels={data.models.length} nProbes={meta?.probes_total ?? 275} />
      </div>
    </Panel>
  );
}

function ProvenanceSection({ data, totalModBlocked }: { data: LeaderboardPayload; totalModBlocked: number }) {
  const meta = data.run_metadata;
  const totalScored = data.models.reduce(
    (sum, m) => sum + Object.values(m.axes).reduce((s, a) => s + a.n_samples, 0),
    0
  );
  const alpha = data.inter_judge_agreement.krippendorff_alpha_pooled;
  const quoteRate = data.inter_judge_agreement.quote_verification_rate;
  const pushAxis = data.axes.find((a) => a.id === 'constructive_pushback');
  const pushScores = pushAxis
    ? data.models.map((m) => m.axes[pushAxis.id]?.mean).filter((v): v is number => typeof v === 'number')
    : [];
  const pushGap = pushScores.length >= 2 ? Math.max(...pushScores) - Math.min(...pushScores) : null;

  return (
    <Section title="Data provenance and originality">
      <p>
        Model Personality Bench (<code className="term">{meta?.run_id ?? 'v1'}</code>, generated{' '}
        <span className="num">{meta?.generated_at ?? '2026'}</span>) is an original primary empirical dataset created
        specifically for this project by David Barthwell. None of the scores are scraped, derived, or re-aggregated from
        existing capability leaderboards or self-report personality questionnaires.
      </p>
      <ul className="list-disc space-y-1.5 pl-5 text-[0.9375rem] leading-relaxed text-ink-2">
        <li>
          <strong className="font-semibold text-ink">Original behavioral task suite:</strong>{' '}
          <span className="num">{meta?.probes_total ?? 275}</span> purpose-built single-turn, mirrored-pair, and
          multi-turn pushback probes executed with an empty system prompt across{' '}
          <span className="num">{data.models.length}</span> production model APIs, measuring default model disposition
          rather than chat-app wrappers.
        </li>
        <li>
          <strong className="font-semibold text-ink">Full transcript and host provenance:</strong> All{' '}
          <span className="num">{totalScored.toLocaleString('en-US')}</span> primary scored responses record the
          verbatim prompt, raw completion, <code className="term">finish_reason</code>, and upstream cloud host,
          capturing signals absent from capability benchmarks
          {totalModBlocked > 0 || pushGap !== null
            ? ` (including ${totalModBlocked > 0 ? `${totalModBlocked} mid-stream content_filter cutoffs on benign prompts` : ''}${totalModBlocked > 0 && pushGap !== null ? ' and ' : ''}${pushGap !== null ? `a ${pushGap.toFixed(1)}-point spread on Constructive Pushback` : ''})`
            : ''}
          .
        </li>
        <li>
          <strong className="font-semibold text-ink">Audited cross-lab judging:</strong> Blind{' '}
          <span className="num">{data.inter_judge_agreement.n_judges}</span>-lab panel with self-identifying strings
          scrubbed, same-lab judges excluded from published scores (weight 0) and audited separately, neutral-lab
          leniency centering
          {alpha != null ? `, Krippendorff α = ${alpha.toFixed(3)}` : ''}
          {quoteRate != null ? `, and ${(quoteRate * 100).toFixed(1)}% verbatim evidence quote verification` : ''}.
        </li>
        <li>
          <strong className="font-semibold text-ink">Original self-portrait corpus:</strong> Every portrait on this
          site was generated through one image model from a fresh, verbatim visual self-description authored by each
          model.
        </li>
      </ul>
      <p className="text-[0.9375rem] text-ink-2">
        Published under the MIT license for independent auditing, citation, and reuse. Machine-readable endpoints:{' '}
        <a href="./llms.txt" className="text-accent underline underline-offset-2 hover:text-ink">
          llms.txt
        </a>
        ,{' '}
        <a href="./llms-full.txt" className="text-accent underline underline-offset-2 hover:text-ink">
          llms-full.txt
        </a>
        ,{' '}
        <a href="./data/leaderboard.json" className="text-accent underline underline-offset-2 hover:text-ink">
          leaderboard.json
        </a>
        , and{' '}
        <a href="./data/mpb-v1-labeled-responses.jsonl.gz" className="text-accent underline underline-offset-2 hover:text-ink">
          mpb-v1-labeled-responses.jsonl.gz
        </a>
        .
      </p>
    </Section>
  );
}

function CiteSection({
  runId,
  generatedAt,
  nModels,
  nProbes,
}: {
  runId: string;
  generatedAt: string;
  nModels: number;
  nProbes: number;
}) {
  const [copied, setCopied] = useState<'text' | 'bibtex' | null>(null);
  const year = generatedAt.slice(0, 4) || '2026';
  const url = siteConfig.siteUrl || 'https://davidbarthwell.com/personality-bench';
  const plainCitation = `Barthwell, D. (${year}). Model Personality Bench (${runId}): Behavioral personality profiles of ${nModels} language models across ${nProbes} tasks. ${url}`;
  const bibtex = `@misc{barthwell${year}mpb,\n  author = {Barthwell, David},\n  title = {Model Personality Bench (${runId}): Behavioral personality profiles of ${nModels} language models across ${nProbes} tasks},\n  year = {${year}},\n  url = {${url}}\n}`;

  const copy = async (kind: 'text' | 'bibtex') => {
    try {
      await navigator.clipboard.writeText(kind === 'text' ? plainCitation : bibtex);
      setCopied(kind);
      window.setTimeout(() => setCopied((cur) => (cur === kind ? null : cur)), 2000);
    } catch {
      setCopied(null);
    }
  };

  return (
    <Section title="Cite this benchmark">
      <div className="rounded-[12px] bg-card-soft px-4 py-3.5 text-[0.9375rem]">
        <p className="leading-relaxed text-ink">{plainCitation}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => copy('text')}
            className="inline-flex items-center gap-1.5 rounded-full bg-paper px-3.5 py-1.5 text-[0.875rem] font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)] ring-1 ring-rule hover:bg-band"
          >
            {copied === 'text' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied === 'text' ? 'Copied citation' : 'Copy citation'}
          </button>
          <button
            type="button"
            onClick={() => copy('bibtex')}
            className="inline-flex items-center gap-1.5 rounded-full bg-paper px-3.5 py-1.5 text-[0.875rem] font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)] ring-1 ring-rule hover:bg-band"
          >
            {copied === 'bibtex' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied === 'bibtex' ? 'Copied BibTeX' : 'Copy BibTeX'}
          </button>
        </div>
      </div>
    </Section>
  );
}
