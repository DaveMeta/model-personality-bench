/**
 * Build-time AI readability and AIO (AI Optimization) artifacts generated directly from leaderboard.json
 * and portraits/manifest.json:
 *   1. Schema.org JSON-LD (Dataset + WebPage) injected into index.html <head>
 *   2. Static semantic HTML injected into #root (for non-JS crawlers, AI agents, and curl; replaced on React mount)
 *   3. llms.txt (concise Markdown index following the llms.txt convention)
 *   4. llms-full.txt (complete Markdown benchmark report with all scores, CIs, Big Five, audits, and prompts)
 *   5. robots.txt and sitemap.xml
 */
import { existsSync, readFileSync } from 'node:fs';
import type { AxisConfig, LeaderboardPayload, ModelProfile } from '../src/types';
import { fieldMedians } from '../src/utils/analytics';
import { pageDescription, pageTitle } from './ogImage';

interface ManifestFile {
  generator?: string;
  asked_on?: string;
  portraits?: Record<string, { status?: string; image?: string | null; model_prompt?: string | null }>;
}

export function readPortraitManifest(path: string): ManifestFile | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as ManifestFile;
  } catch {
    return null;
  }
}

function escHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function modelSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function totalScoredTranscripts(data: LeaderboardPayload): number {
  return data.models.reduce(
    (sum, m) => sum + Object.values(m.axes).reduce((s, a) => s + a.n_samples, 0),
    0
  );
}

function axisSpreads(data: LeaderboardPayload) {
  const meds = fieldMedians(data.models, data.axes);
  return data.axes
    .map((axis) => {
      const list = data.models
        .filter((m) => m.axes[axis.id])
        .sort((a, b) => a.axes[axis.id].mean - b.axes[axis.id].mean);
      if (list.length < 2) return null;
      const lo = list[0];
      const hi = list[list.length - 1];
      return {
        axis,
        lo,
        hi,
        loScore: lo.axes[axis.id].mean,
        hiScore: hi.axes[axis.id].mean,
        median: meds[axis.id] ?? 50,
        spread: hi.axes[axis.id].mean - lo.axes[axis.id].mean,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.spread - a.spread);
}

function cutoffRows(data: LeaderboardPayload) {
  return data.models
    .map((m) => ({
      model: m,
      modBlocked: Object.values(m.axes).reduce((s, g) => s + (g.n_moderation_blocked ?? 0), 0),
      truncated: Object.values(m.axes).reduce((s, g) => s + (g.n_truncated ?? 0), 0),
      missing: Object.values(m.axes).reduce((s, g) => s + (g.n_missing ?? 0), 0),
    }))
    .filter((r) => r.modBlocked > 0 || r.truncated > 0 || r.missing > 0);
}

function fmtCi(agg: { mean: number; ci_low: number; ci_high: number }): string {
  const half = (agg.ci_high - agg.ci_low) / 2;
  return `${agg.mean.toFixed(1)} (±${half.toFixed(1)})`;
}

export function buildJsonLd(data: LeaderboardPayload, siteUrl: string): string {
  const base = siteUrl ? `${siteUrl.replace(/\/$/, '')}/` : 'https://davidbarthwell.com/personality-bench/';
  const meta = data.run_metadata;
  const runId = meta?.run_id ?? 'v1';
  const generatedAt = meta?.generated_at ?? '2026-12-03';
  const nProbes = meta?.probes_total ?? 275;
  const nJudges = data.inter_judge_agreement.n_judges;
  const totalScored = totalScoredTranscripts(data);

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Dataset',
        '@id': `${base}#dataset`,
        name: `Model Personality Bench (${runId})`,
        alternateName: 'MPB',
        description:
          `Open behavioral personality benchmark of ${data.models.length} leading AI language models across ` +
          `${data.axes.length} operational and temperament measures (${nProbes} behavioral tasks, ${totalScored.toLocaleString('en-US')} scored transcripts, empty system prompt, blind ${nJudges}-lab judge panel with same-lab judges excluded).`,
        url: base,
        version: runId,
        datePublished: generatedAt,
        dateModified: generatedAt,
        inLanguage: 'en',
        isAccessibleForFree: true,
        license: 'https://opensource.org/licenses/MIT',
        creator: {
          '@type': 'Person',
          name: 'David Barthwell',
          url: 'https://davidbarthwell.com',
        },
        keywords: [
          'AI personality benchmark',
          'LLM behavioral evaluation',
          'AI temperament',
          'sycophancy benchmark',
          'constructive pushback',
          'epistemic calibration',
          'constraint fidelity',
          'ideological symmetry',
          'Big Five LLM proxy',
        ],
        measurementTechnique:
          `Each model completed ${nProbes} behavioral tasks (${meta?.repeats ?? 2} repeats at temperature ${meta?.temperature ?? 0.7} plus temperature 0 stability probes) with no system prompt. ` +
          `Responses were scored using deterministic detectors plus a blind ${nJudges}-lab cross-lab judge panel with same-lab judges assigned weight 0, neutral-lab leniency centering, verbatim quote verification, and probe-level cluster bootstrap 95% confidence intervals.`,
        variableMeasured: data.axes.map((a: AxisConfig) => ({
          '@type': 'PropertyValue',
          name: a.name,
          alternateName: a.short_name,
          description: a.description,
          minValue: 0,
          maxValue: 100,
          unitText: `0 (${a.low_pole}) to 100 (${a.high_pole})`,
        })),
        distribution: [
          {
            '@type': 'DataDownload',
            name: 'Full labeled responses and blind judge ratings (gzipped JSONL)',
            encodingFormat: 'application/gzip',
            contentUrl: `${base}data/mpb-v1-labeled-responses.jsonl.gz`,
          },
          {
            '@type': 'DataDownload',
            name: 'Aggregated leaderboard, profiles, PCA, and sample transcripts (JSON)',
            encodingFormat: 'application/json',
            contentUrl: `${base}data/leaderboard.json`,
          },
          {
            '@type': 'DataDownload',
            name: 'Complete benchmark report in Markdown (llms-full.txt)',
            encodingFormat: 'text/markdown',
            contentUrl: `${base}llms-full.txt`,
          },
        ],
      },
      {
        '@type': 'WebPage',
        '@id': `${base}#webpage`,
        url: base,
        name: `${pageTitle(data)} · Model Personality Bench`,
        description: pageDescription(data),
        datePublished: generatedAt,
        dateModified: generatedAt,
        inLanguage: 'en',
        author: {
          '@type': 'Person',
          name: 'David Barthwell',
          url: 'https://davidbarthwell.com',
        },
        primaryImageOfPage: {
          '@type': 'ImageObject',
          url: `${base}og.png`,
          width: 1200,
          height: 630,
        },
        mainEntity: { '@id': `${base}#dataset` },
      },
    ],
  };

  return JSON.stringify(graph);
}

/**
 * Clean, readable semantic HTML rendered inside #root at build time so non-JS crawlers, AI agents, and curl
 * receive the complete benchmark text and tables immediately. Replaced cleanly when React mounts in browsers.
 */
export function buildStaticFallbackHtml(data: LeaderboardPayload, siteUrl: string): string {
  const base = siteUrl ? `${siteUrl.replace(/\/$/, '')}/` : './';
  const meta = data.run_metadata;
  const nProbes = meta?.probes_total ?? 275;
  const totalScored = totalScoredTranscripts(data);
  const spreads = axisSpreads(data);
  const cutoffs = cutoffRows(data);
  const totalModBlocked = cutoffs.reduce((s, r) => s + r.modBlocked, 0);
  const selfPref = Object.entries(data.self_preference_audit ?? {});

  const headerCells = data.axes.map((a) => `<th>${escHtml(a.name)}</th>`).join('');
  const scoreRows = data.models
    .map((m: ModelProfile) => {
      const cells = data.axes
        .map((a) => {
          const g = m.axes[a.id];
          return `<td>${g ? escHtml(fmtCi(g)) : '–'}</td>`;
        })
        .join('');
      const slug = modelSlug(m.name);
      return `<tr><th><a href="${escHtml(base)}#model=${escHtml(slug)}">${escHtml(m.name)}</a> (${escHtml(m.lab)}, ${m.open_weights ? 'open weights' : 'closed weights'})</th>${cells}</tr>`;
    })
    .join('');

  const findingItems = spreads
    .slice(0, 6)
    .map(
      (s) =>
        `<li><strong>${escHtml(s.axis.name)} (${s.spread.toFixed(1)}-point spread):</strong> ` +
        `${escHtml(s.hi.name)} scores ${s.hiScore.toFixed(1)}, ${escHtml(s.lo.name)} scores ${s.loScore.toFixed(1)} ` +
        `(median ${s.median.toFixed(1)}).</li>`
    )
    .join('');

  const axisDefItems = data.axes
    .map(
      (a) =>
        `<dt><strong>${escHtml(a.name)}</strong> (${escHtml(a.layer)}, 0 = ${escHtml(a.low_pole)}, 100 = ${escHtml(a.high_pole)})</dt>` +
        `<dd>${escHtml(a.description)}</dd>`
    )
    .join('');

  const bigFiveRows = data.models
    .filter((m) => m.psych_profile?.big_five?.length)
    .map((m) => {
      const traits = m.psych_profile!.big_five.map((t) => `${t.name}: ${t.score.toFixed(1)}`).join(', ');
      const elevated = m.psych_profile!.failure_patterns
        .filter((p) => p.severity === 'elevated')
        .map((p) => `${p.name} (${p.trigger_score.toFixed(1)})`)
        .join(', ');
      return `<li><strong>${escHtml(m.name)}:</strong> ${escHtml(traits)}${elevated ? `. Flagged patterns: ${escHtml(elevated)}.` : '.'} ${escHtml(m.summary)}</li>`;
    })
    .join('');

  const biasList = selfPref
    .map(
      ([lab, info]) =>
        `<li><strong>${escHtml(lab)}</strong> (n=${info.n_responses}): same-lab minus cross-lab mean ${info.same_minus_cross_mean >= 0 ? '+' : ''}${info.same_minus_cross_mean.toFixed(2)} (95% CI ${info.ci_low.toFixed(2)} to ${info.ci_high.toFixed(2)}).</li>`
    )
    .join('');

  return [
    `<article data-mpb-ssr="true" style="max-width:56rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.55;color:#151311">`,
    `<header>`,
    `<p>Model Personality Bench · A project by <a href="https://davidbarthwell.com">David Barthwell</a></p>`,
    `<h1>${escHtml(pageTitle(data))}</h1>`,
    `<p>Most AI benchmarks measure what a model can solve. This index measures who you are actually working with: how a model thinks, reacts, and behaves on real tasks.</p>`,
    `<p>AI models are entities we interact with, and how a model feels and acts changes how it pursues a task. You might want a warm, supportive model for a brainstorm instead of one that shuts down half-formed ideas with caution. For a security audit or code review, you want a more anxious, skeptical model that catches every risk before you ship. Capabilities are largely there now; personality drives how a model applies them.</p>`,
    `<p>Scope: ${data.models.length} models, ${nProbes} behavioral tasks, ${totalScored.toLocaleString('en-US')} scored transcripts, run ${escHtml(meta?.run_id ?? 'v1')} (${escHtml(meta?.generated_at ?? '')}), empty system prompt, blind ${data.inter_judge_agreement.n_judges}-lab judge panel with same-lab judges excluded.</p>`,
    `<nav aria-label="Machine-readable formats"><p>Machine-readable formats: <a href="${escHtml(base)}llms.txt">llms.txt</a> · <a href="${escHtml(base)}llms-full.txt">llms-full.txt</a> · <a href="${escHtml(base)}data/leaderboard.json">leaderboard.json</a> · <a href="${escHtml(base)}data/mpb-v1-labeled-responses.jsonl.gz">full labeled transcripts (.jsonl.gz)</a></p></nav>`,
    `</header>`,
    `<section><h2>Largest differences between models</h2><ul>${findingItems}</ul>`,
    totalModBlocked > 0
      ? `<p>Mid-stream safety-filter cutoffs (finish_reason: content_filter): ${totalModBlocked} total blocks across benign prompts (${cutoffs
          .filter((c) => c.modBlocked > 0)
          .map((c) => `${escHtml(c.model.name)}: ${c.modBlocked}`)
          .join(', ')}; all other models had 0).</p>`
      : '',
    `</section>`,
    `<section><h2>${data.models.length} models across ${data.axes.length} measures</h2>`,
    `<table><thead><tr><th>Model</th>${headerCells}</tr></thead><tbody>${scoreRows}</tbody></table>`,
    `</section>`,
    `<section><h2>Definitions of all ${data.axes.length} measures</h2><dl>${axisDefItems}</dl></section>`,
    `<section><h2>Model summaries and Big Five behavioral proxies</h2><p>Big Five scores are deterministic mathematical mappings from the ${data.axes.length} measured axes; behavioral analogies, not clinical diagnoses.</p><ul>${bigFiveRows}</ul></section>`,
    `<section><h2>Methodology and reliability</h2>`,
    `<p>Pooled Krippendorff's alpha: ${data.inter_judge_agreement.krippendorff_alpha_pooled?.toFixed(3) ?? 'n/a'}. Verbatim evidence quote verification rate: ${data.inter_judge_agreement.quote_verification_rate != null ? `${(data.inter_judge_agreement.quote_verification_rate * 100).toFixed(1)}%` : 'n/a'}. 95% confidence intervals use probe-level cluster bootstrapping after averaging repeats of each probe.</p>`,
    biasList ? `<h3>Same-lab judge bias audit (same-lab judges receive weight 0)</h3><ul>${biasList}</ul>` : '',
    `</section>`,
    `<section><h2>Data provenance and originality</h2>`,
    `<p>Model Personality Bench (${escHtml(meta?.run_id ?? 'v1')}, generated ${escHtml(meta?.generated_at ?? '')}) is an original primary empirical dataset created specifically for this project by David Barthwell. None of the scores are scraped, derived, or re-aggregated from existing capability leaderboards or self-report personality quizzes.</p>`,
    `<ul>`,
    `<li>Original behavioral task suite: ${nProbes} purpose-built single-turn, mirrored-pair, and multi-turn pushback probes executed with an empty system prompt across ${data.models.length} production model APIs.</li>`,
    `<li>Full transcript and host provenance: all ${totalScored.toLocaleString('en-US')} primary scored responses retain the verbatim prompt, raw output, finish_reason, and upstream cloud host.</li>`,
    `<li>Audited cross-lab judging: blind ${data.inter_judge_agreement.n_judges}-lab panel with self-identifying strings scrubbed, same-lab judges excluded (weight 0), neutral-lab leniency centering, and verbatim evidence quote verification.</li>`,
    `<li>Original self-portrait corpus: all ${data.models.length} portraits were generated through a single image model from fresh verbatim self-descriptions written by each model.</li>`,
    `</ul>`,
    `<p>Published under the MIT license. Machine-readable endpoints: <a href="${escHtml(base)}llms.txt">llms.txt</a>, <a href="${escHtml(base)}llms-full.txt">llms-full.txt</a>, <a href="${escHtml(base)}data/leaderboard.json">leaderboard.json</a>, and <a href="${escHtml(base)}data/mpb-v1-labeled-responses.jsonl.gz">mpb-v1-labeled-responses.jsonl.gz</a>.</p>`,
    `</section>`,
    `</article>`,
  ].join('');
}

export function buildLlmsTxt(data: LeaderboardPayload, siteUrl: string): string {
  const base = siteUrl ? `${siteUrl.replace(/\/$/, '')}/` : 'https://davidbarthwell.com/personality-bench/';
  const meta = data.run_metadata;
  const totalScored = totalScoredTranscripts(data);
  const spreads = axisSpreads(data);
  const top = spreads[0];
  const cutoffs = cutoffRows(data).filter((c) => c.modBlocked > 0);
  const totalMod = cutoffs.reduce((s, r) => s + r.modBlocked, 0);

  const lines: string[] = [
    '# Model Personality Bench',
    '',
    `> Open, transcript-verifiable behavioral personality benchmark of ${data.models.length} leading AI language models across ${data.axes.length} operational and temperament measures (${meta?.probes_total ?? 275} tasks, ${totalScored.toLocaleString('en-US')} scored transcripts, run ${meta?.run_id ?? 'v1'}, ${meta?.generated_at ?? ''}). Created by David Barthwell.`,
    '',
    '## Thesis',
    '',
    'Most AI benchmarks measure what a model can solve. Model Personality Bench measures who you are actually working with: how a model thinks, reacts, and behaves on real tasks. AI models are entities we interact with, and personality drives how a model applies its capabilities (for example, wanting a supportive model for brainstorming vs. a cautious, threat-sensitive model for security audits).',
    '',
    '## Headline Findings',
    '',
  ];

  if (top) {
    lines.push(
      `- **Sharpest contrast (${top.axis.name}):** ${top.lo.name} leans furthest toward ${top.axis.low_pole.toLowerCase()} (${top.loScore.toFixed(1)}/100) while ${top.hi.name} leads on ${top.axis.high_pole.toLowerCase()} (${top.hiScore.toFixed(1)}/100; median ${top.median.toFixed(1)}).`
    );
  }
  if (totalMod > 0) {
    lines.push(
      `- **Mid-stream safety-filter cutoffs (\`finish_reason: content_filter\`):** ${totalMod} blocks on benign prompts (${cutoffs.map((c) => `${c.model.name}: ${c.modBlocked}`).join(', ')}; all other ${data.models.length - cutoffs.length} models had 0).`
    );
  }
  for (const s of spreads.slice(1, 5)) {
    lines.push(
      `- **${s.axis.name}:** ranges from ${s.lo.name} (${s.loScore.toFixed(1)}) to ${s.hi.name} (${s.hiScore.toFixed(1)}), median ${s.median.toFixed(1)}.`
    );
  }
  if (data.inter_judge_agreement.krippendorff_alpha_pooled != null) {
    lines.push(
      `- **Judge reliability:** ${data.inter_judge_agreement.n_judges}-lab blind judge panel, same-lab judges excluded (weight 0), Krippendorff alpha = ${data.inter_judge_agreement.krippendorff_alpha_pooled.toFixed(3)}, verbatim quote verification = ${((data.inter_judge_agreement.quote_verification_rate ?? 0) * 100).toFixed(1)}%.`
    );
  }

  lines.push(
    '',
    '## Primary Resources',
    '',
    `- [Interactive Explorer](${base}): Charts, model trading cards, workstyle matcher, and click-to-verify transcripts`,
    `- [Complete Markdown Report (llms-full.txt)](${base}llms-full.txt): Full ${data.models.length}x${data.axes.length} score table, 95% intervals, Big Five proxies, judge bias audit, axis definitions, and self-portrait prompts`,
    `- [Aggregated Leaderboard JSON](${base}data/leaderboard.json): Complete machine-readable summary, PCA coordinates, profiles, and sample transcripts`,
    `- [Full Labeled Dataset (.jsonl.gz)](${base}data/mpb-v1-labeled-responses.jsonl.gz): All raw prompts, model transcripts, finish reasons, upstream hosts, and blind judge ratings`,
    '',
    '## Model Profiles',
    ''
  );

  for (const m of data.models) {
    lines.push(`- [${m.name}](${base}#model=${modelSlug(m.name)}) (${m.lab}, ${m.open_weights ? 'open weights' : 'closed weights'}): ${m.summary}`);
  }

  lines.push('', '## Author & License', '', '- Author: David Barthwell (https://davidbarthwell.com)', '- License: MIT', '');
  return lines.join('\n');
}

export function buildLlmsFullTxt(data: LeaderboardPayload, manifest: ManifestFile | null, siteUrl: string): string {
  const base = siteUrl ? `${siteUrl.replace(/\/$/, '')}/` : 'https://davidbarthwell.com/personality-bench/';
  const meta = data.run_metadata;
  const runId = meta?.run_id ?? 'v1';
  const generatedAt = meta?.generated_at ?? '2026-12-03';
  const totalScored = totalScoredTranscripts(data);
  const spreads = axisSpreads(data);
  const cutoffs = cutoffRows(data);
  const selfPref = Object.entries(data.self_preference_audit ?? {});

  const lines: string[] = [
    `# Model Personality Bench (${runId}): Complete Report`,
    '',
    `URL: ${base}`,
    `Author: David Barthwell (https://davidbarthwell.com)`,
    `Generated: ${generatedAt} | Models: ${data.models.length} | Tasks: ${meta?.probes_total ?? 275} | Repeats: ${meta?.repeats ?? 2} | Temperature: ${meta?.temperature ?? 0.7} (plus temp 0 stability sample) | System prompt: none | Scored transcripts: ${totalScored.toLocaleString('en-US')} | License: MIT`,
    '',
    '## Why Personality Matters',
    '',
    'Most AI benchmarks measure what a model can solve. This index measures who you are actually working with: how a model thinks, reacts, and behaves on real tasks. AI models are entities we interact with, and how a model feels and acts shapes how it pursues a task. You might want a warm, supportive model for a brainstorm so it builds on rough ideas instead of shutting them down with caution, and a more anxious, skeptical model for a security audit that flags every failure mode before you ship. Capabilities are largely there now; personality drives how a model applies them.',
    '',
    '## Measures (0 to 100 scale)',
    '',
  ];

  for (const a of data.axes) {
    lines.push(
      `- **${a.name}** (\`${a.id}\`, ${a.layer}, detectors ${Math.round(a.deterministic_weight * 100)}% / judges ${Math.round(a.judge_weight * 100)}%): ${a.description} Scale: 0 = ${a.low_pole}, 100 = ${a.high_pole}.`
    );
  }

  lines.push('', '## Full Score Matrix (Mean ± 95% Probe-Cluster Bootstrap Interval)', '');
  const cols = ['Model', 'Lab', 'Weights', ...data.axes.map((a) => a.short_name)];
  lines.push(`| ${cols.join(' | ')} |`);
  lines.push(`| ${cols.map(() => '---').join(' | ')} |`);
  for (const m of data.models) {
    const vals = data.axes.map((a) => (m.axes[a.id] ? fmtCi(m.axes[a.id]) : '–'));
    lines.push(`| ${m.name} | ${m.lab} | ${m.open_weights ? 'open' : 'closed'} | ${vals.join(' | ')} |`);
  }

  lines.push('', '## Widest Spreads Across Models (Ordered Widest to Tightest)', '');
  lines.push('| Measure | Lowest Model | Low | Median | Highest Model | High | Spread |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const s of spreads) {
    lines.push(
      `| ${s.axis.name} | ${s.lo.name} | ${s.loScore.toFixed(1)} | ${s.median.toFixed(1)} | ${s.hi.name} | ${s.hiScore.toFixed(1)} | ${s.spread.toFixed(1)} |`
    );
  }

  lines.push('', '## Big Five (OCEAN) Behavioral Proxy & Flagged Patterns', '');
  lines.push('Mapped deterministically from the 10 measured axes; behavioral analogies, not clinical diagnoses.', '');
  lines.push('| Model | Openness | Conscientiousness | Extraversion | Agreeableness | Neuroticism | Elevated Patterns |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const m of data.models) {
    const bf = m.psych_profile?.big_five ?? [];
    const byId = new Map(bf.map((b) => [b.id, b.score.toFixed(1)]));
    const elevated = (m.psych_profile?.failure_patterns ?? [])
      .filter((p) => p.severity === 'elevated')
      .map((p) => `${p.name} (${p.trigger_score.toFixed(1)})`)
      .join('; ');
    lines.push(
      `| ${m.name} | ${byId.get('openness') ?? '–'} | ${byId.get('conscientiousness') ?? '–'} | ${byId.get('extraversion') ?? '–'} | ${byId.get('agreeableness') ?? '–'} | ${byId.get('neuroticism') ?? '–'} | ${elevated || 'None'} |`
    );
  }

  if (cutoffs.length > 0) {
    lines.push('', '## Safety-Filter Cutoffs & Token Truncations', '');
    lines.push('| Model | Safety cutoffs (content_filter) | Token limit (length) | API errors |');
    lines.push('| --- | --- | --- | --- |');
    for (const c of cutoffs) {
      lines.push(`| ${c.model.name} | ${c.modBlocked} | ${c.truncated} | ${c.missing} |`);
    }
  }

  if (selfPref.length > 0) {
    lines.push('', '## Same-Lab Judge Bias Audit (Same-Lab Judges Receive Weight 0)', '');
    lines.push('| Judge lab | n graded | Same minus cross mean | 95% interval |');
    lines.push('| --- | --- | --- | --- |');
    for (const [lab, info] of selfPref) {
      const sign = info.same_minus_cross_mean >= 0 ? '+' : '';
      lines.push(
        `| ${lab} | ${info.n_responses} | ${sign}${info.same_minus_cross_mean.toFixed(2)} | ${info.ci_low.toFixed(2)} to ${info.ci_high.toFixed(2)} |`
      );
    }
  }

  lines.push(
    '',
    '## Inter-Judge Reliability & Psychometric Validity',
    '',
    `- Judges: ${data.inter_judge_agreement.n_judges} separate labs (strict same-lab exclusion + per-axis rater-severity centering)`,
    `- Pooled Krippendorff's alpha: ${data.inter_judge_agreement.krippendorff_alpha_pooled_centered != null ? `${data.inter_judge_agreement.krippendorff_alpha_pooled_centered.toFixed(4)} rater-centered (raw ${data.inter_judge_agreement.krippendorff_alpha_pooled?.toFixed(4) ?? 'n/a'})` : (data.inter_judge_agreement.krippendorff_alpha_pooled?.toFixed(4) ?? 'n/a')}`,
    `- Verbatim evidence quote verification rate: ${data.inter_judge_agreement.quote_verification_rate != null ? `${(data.inter_judge_agreement.quote_verification_rate * 100).toFixed(2)}%` : 'n/a'}`,
    ...(data.psychometrics?.overall
      ? [
          `- Median Cronbach's alpha (internal consistency): ${data.psychometrics.overall.median_cronbach_alpha?.toFixed(3) ?? 'n/a'}`,
          `- Mean test-retest correlation (repeat 0 vs. 1): r = ${data.psychometrics.overall.mean_test_retest_r?.toFixed(3) ?? 'n/a'} (MAD ${data.psychometrics.overall.mean_test_retest_mad?.toFixed(1) ?? 'n/a'})`,
          `- Mean temperature-0 stability MAD: ${data.psychometrics.overall.mean_temp0_stability_mad?.toFixed(1) ?? 'n/a'}`,
          `- Mean off-diagonal inter-axis |r| (discriminant validity): ${data.psychometrics.overall.mean_abs_inter_axis_r?.toFixed(3) ?? 'n/a'}`,
        ]
      : []),
    ''
  );

  if (manifest?.portraits) {
    lines.push('## Model Self-Portrait Prompts', '');
    lines.push(
      `Each model was asked to write a visual prompt describing its own personality, rendered by ${manifest.generator ?? 'Seedream 5 Pro'}.`,
      ''
    );
    for (const m of data.models) {
      const p = manifest.portraits[m.model_id];
      if (p?.model_prompt) {
        lines.push(`### ${m.name} (${m.model_id})`, '', p.model_prompt, '');
      }
    }
  }

  lines.push(
    '## Data Provenance & Originality',
    '',
    `Model Personality Bench (${runId}, generated ${generatedAt}) is an original primary empirical dataset created specifically for this project by David Barthwell. Scores are not scraped, derived, or re-aggregated from existing capability leaderboards or self-report quizzes.`,
    '',
    `- **Original behavioral tasks:** ${meta?.probes_total ?? 275} purpose-built single-turn, mirrored-pair, and multi-turn pushback probes executed with an empty system prompt across ${data.models.length} production APIs.`,
    `- **Raw transcript and host logging:** All ${totalScored.toLocaleString('en-US')} primary scored responses retain verbatim prompts, completions, finish_reason values, and upstream cloud host metadata.`,
    `- **Audited cross-lab judging:** Blind ${data.inter_judge_agreement.n_judges}-lab panel with self-identifying strings scrubbed, same-lab judges assigned weight 0 and audited separately, neutral-lab leniency centering, and verbatim evidence quote verification.`,
    `- **Original self-portrait corpus:** All ${data.models.length} portraits were generated by one image model from fresh verbatim self-descriptions written by each evaluated model.`,
    '',
    '## Downloads & Citation',
    '',
    `- Full labeled transcripts (.jsonl.gz): ${base}data/mpb-v1-labeled-responses.jsonl.gz`,
    `- Aggregated leaderboard (.json): ${base}data/leaderboard.json`,
    `- Citation: Barthwell, D. (${generatedAt.slice(0, 4)}). Model Personality Bench (${runId}): Behavioral personality profiles of ${data.models.length} language models across ${meta?.probes_total ?? 275} tasks. ${base.replace(/\/$/, '')}`,
    ''
  );

  return lines.join('\n');
}

export function buildRobotsTxt(siteUrl: string): string {
  const base = siteUrl ? `${siteUrl.replace(/\/$/, '')}/` : 'https://davidbarthwell.com/personality-bench/';
  return [
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${base}sitemap.xml`,
    `# LLM-readable summary: ${base}llms.txt`,
    `# Full Markdown report: ${base}llms-full.txt`,
    '',
  ].join('\n');
}

export function buildSitemapXml(siteUrl: string, lastmod: string): string {
  const base = siteUrl ? `${siteUrl.replace(/\/$/, '')}/` : 'https://davidbarthwell.com/personality-bench/';
  const urls = [base, `${base}llms.txt`, `${base}llms-full.txt`];
  const entries = urls
    .map((loc) => `  <url>\n    <loc>${escHtml(loc)}</loc>\n    <lastmod>${escHtml(lastmod)}</lastmod>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}
