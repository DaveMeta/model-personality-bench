import { useMemo, useState, type ReactNode } from 'react';
import type { AxisAggregate, AxisConfig, LeaderboardPayload, ModelProfile } from '../types';
import { DISPLAY } from '../config';
import { fmtSigned, rampFloor } from '../utils/analytics';
import { compareFinding } from '../utils/findings';
import {
  DataTable,
  FloatingTip,
  Panel,
  downloadText,
  toCsv,
  useElementWidth,
  type PanelView,
  type TableColumn,
} from './ui';

const C = DISPLAY.colors;
/** Under this width the measure name moves above its dumbbell (manual §12). */
const NARROW = 700;
const DOT_R = 6;
const ROW_H = 44;
/** Round tick steps the scale may use, smallest first. */
const TICK_STEPS = [5, 10, 20, 25, 50];
/** Minimum pixels between scale ticks. */
const TICK_SPACING = 90;

/** Ticks from the floor to 100: the floor, round multiples of a step in between, and 100. */
function scaleTicks(floor: number, trackW: number): number[] {
  const maxTicks = Math.max(2, Math.floor(trackW / TICK_SPACING) + 1);
  const span = 100 - floor;
  const step = TICK_STEPS.find((s) => span / s + 1 <= maxTicks);
  const ticks = [floor];
  if (step) for (let t = Math.ceil((floor + step / 2) / step) * step; t < 100 - step / 2; t += step) ticks.push(t);
  ticks.push(100);
  return ticks;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function distance(a: ModelProfile, b: ModelProfile, axes: AxisConfig[]): number {
  let sum = 0;
  for (const axis of axes) {
    const va = a.axes[axis.id];
    const vb = b.axes[axis.id];
    if (va && vb) sum += (va.mean - vb.mean) ** 2;
  }
  return Math.sqrt(sum);
}

function mostDifferent(from: ModelProfile | undefined, models: ModelProfile[], axes: AxisConfig[]): ModelProfile | undefined {
  if (!from) return undefined;
  let best: ModelProfile | undefined;
  let bestD = -1;
  for (const m of models) {
    if (m.model_id === from.model_id) continue;
    const d = distance(from, m, axes);
    if (d > bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

const overlaps = (a: AxisAggregate, b: AxisAggregate) => a.ci_low <= b.ci_high && b.ci_low <= a.ci_high;

const interval = (g: AxisAggregate) => `${g.ci_low.toFixed(1)}–${g.ci_high.toFixed(1)}`;

function Dot({ hollow, size = 14 }: { hollow: boolean; size?: number }) {
  const c = size / 2;
  return (
    <svg width={size} height={size} aria-hidden="true" className="inline-block shrink-0">
      {hollow ? (
        <circle cx={c} cy={c} r={DOT_R - 1} fill={C.paper} stroke={C.ink} strokeWidth={2} />
      ) : (
        <circle cx={c} cy={c} r={DOT_R} fill={C.ink} />
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Figure 4: compare two models                                         */
/* ------------------------------------------------------------------ */

interface CompareRow {
  axis: AxisConfig;
  a: AxisAggregate | undefined;
  b: AxisAggregate | undefined;
}

interface DotHover {
  model: ModelProfile;
  axis: AxisConfig;
  agg: AxisAggregate;
  rect: DOMRect;
}

export function CompareSection({
  data,
  onSelectCell,
}: {
  data: LeaderboardPayload;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
}) {
  const { models, axes } = data;
  const [view, setView] = useState<PanelView>('chart');
  const [aId, setAId] = useState<string>(() => models[0]?.model_id ?? '');
  const [bId, setBId] = useState<string>(() => mostDifferent(models[0], models, axes)?.model_id ?? '');
  const [hover, setHover] = useState<DotHover | null>(null);
  const [ref, width] = useElementWidth<HTMLDivElement>(900);

  const modelA = models.find((m) => m.model_id === aId);
  const modelB = models.find((m) => m.model_id === bId);

  const rows: CompareRow[] = useMemo(
    () => axes.map((axis) => ({ axis, a: modelA?.axes[axis.id], b: modelB?.axes[axis.id] })),
    [axes, modelA, modelB]
  );

  const narrow = width < NARROW;
  const labelCol = narrow ? 0 : 224;
  const diffCol = narrow ? 92 : 116;
  const gap = 16;
  const trackW = Math.max(160, width - labelCol - diffCol - gap * (narrow ? 1 : 2));
  const pad = DOT_R + 4;
  // The scale starts at the data floor (lowest score, rounded down), so close scores stay apart at any width.
  const floor = useMemo(() => rampFloor(models), [models]);
  /** Screen x; an interval end below the floor is drawn at the floor, without its end cap. */
  const sx = (v: number) => pad + ((Math.max(v, floor) - floor) / Math.max(1, 100 - floor)) * (trackW - 2 * pad);
  const ticks = scaleTicks(floor, trackW - 2 * pad);
  const grid = narrow ? `${trackW}px ${diffCol}px` : `${labelCol}px ${trackW}px ${diffCol}px`;

  const selectCls = 'border border-[#d6d6d6] bg-paper px-2 py-1 text-[0.9375rem] text-ink max-w-[16rem]';
  const controls = (
    <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
      <label className="inline-flex items-center gap-2 text-[0.9375rem]">
        <Dot hollow={false} />
        <span className="text-ink-3">Model A:</span>
        <select className={selectCls} value={aId} onChange={(e) => setAId(e.target.value)}>
          {models.map((m) => (
            <option key={m.model_id} value={m.model_id}>
              {m.name} ({m.lab})
            </option>
          ))}
        </select>
      </label>
      <label className="inline-flex items-center gap-2 text-[0.9375rem]">
        <Dot hollow />
        <span className="text-ink-3">Model B:</span>
        <select className={selectCls} value={bId} onChange={(e) => setBId(e.target.value)}>
          {models.map((m) => (
            <option key={m.model_id} value={m.model_id}>
              {m.name} ({m.lab})
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  const tableColumns: TableColumn<CompareRow>[] = [
    { key: 'axis', label: 'Measure', value: (r) => r.axis.name },
    { key: 'a', label: `A: ${modelA?.name ?? ''}`, numeric: true, value: (r) => r.a?.mean ?? NaN, format: (r) => r.a?.mean.toFixed(1) ?? '–' },
    { key: 'ai', label: 'A 95% interval', numeric: true, value: (r) => r.a?.ci_low ?? NaN, format: (r) => (r.a ? interval(r.a) : '–') },
    { key: 'b', label: `B: ${modelB?.name ?? ''}`, numeric: true, value: (r) => r.b?.mean ?? NaN, format: (r) => r.b?.mean.toFixed(1) ?? '–' },
    { key: 'bi', label: 'B 95% interval', numeric: true, value: (r) => r.b?.ci_low ?? NaN, format: (r) => (r.b ? interval(r.b) : '–') },
    {
      key: 'diff',
      label: 'A − B',
      numeric: true,
      value: (r) => (r.a && r.b ? r.a.mean - r.b.mean : NaN),
      format: (r) => (r.a && r.b ? fmtSigned(r.a.mean - r.b.mean) : '–'),
    },
    { key: 'noise', label: 'Within noise', value: (r) => (r.a && r.b ? (overlaps(r.a, r.b) ? 'yes' : 'no') : '–') },
  ];

  const csv = () => {
    const header = ['axis', 'model_a', 'a_score', 'a_ci_low', 'a_ci_high', 'model_b', 'b_score', 'b_ci_low', 'b_ci_high', 'a_minus_b', 'within_noise'];
    const body = rows.map((r) => [
      r.axis.id,
      modelA?.name ?? null,
      r.a?.mean ?? null,
      r.a?.ci_low ?? null,
      r.a?.ci_high ?? null,
      modelB?.name ?? null,
      r.b?.mean ?? null,
      r.b?.ci_low ?? null,
      r.b?.ci_high ?? null,
      r.a && r.b ? Math.round((r.a.mean - r.b.mean) * 100) / 100 : null,
      r.a && r.b ? overlaps(r.a, r.b) : null,
    ]);
    downloadText(toCsv(header, body), `model-personality-bench-compare-${aId}-vs-${bId}.csv`.replaceAll('/', '_'), 'text/csv;charset=utf-8');
  };

  const dotProps = (model: ModelProfile, axis: AxisConfig, agg: AxisAggregate, which: 'A' | 'B') => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': `Model ${which}, ${model.name}, ${axis.name}: ${agg.mean.toFixed(1)}, 95% interval ${interval(agg)}. Open transcripts.`,
    className: 'cursor-pointer outline-none',
    onClick: () => onSelectCell(model, axis),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectCell(model, axis);
      }
    },
    onMouseEnter: (e: React.MouseEvent<SVGGElement>) => setHover({ model, axis, agg, rect: e.currentTarget.getBoundingClientRect() }),
    onFocus: (e: React.FocusEvent<SVGGElement>) => setHover({ model, axis, agg, rect: e.currentTarget.getBoundingClientRect() }),
    onMouseLeave: () => setHover(null),
    onBlur: () => setHover(null),
  });

  const same = modelA && modelB && modelA.model_id === modelB.model_id;
  const headline = modelA && modelB && !same ? compareFinding(modelA, modelB, axes) : 'Compare any two models';

  return (
    <Panel
      id="compare"
      figure="Figure 6 · Head to head"
      title={headline}
      headlineText={headline}
      share={{ format: 'portrait' }}
      definition={`Each row is one measure: model A is the filled dot, model B the hollow one, and the whiskers are their 95% intervals. The scale starts at ${floor}, the lowest score in the data rounded down, not at 0.`}
      view={view}
      onView={setView}
      downloads={[{ label: 'CSV (this comparison)', run: csv }]}
      controls={controls}
      legend={
        view === 'chart' && (
          <p className="max-w-[46rem]">
            The number on the right is A minus B. It is greyed and marked “within noise” when the two 95% intervals
            overlap. Click a dot to read the transcripts behind that score.
            {same && <span className="text-ink"> Both selects show the same model; pick a different one to compare.</span>}
          </p>
        )
      }
    >
      <div ref={ref}>
        {view === 'table' ? (
          <DataTable caption="Two models compared on every measure" rows={rows} columns={tableColumns} rowKey={(r) => r.axis.id} />
        ) : !modelA || !modelB ? (
          <p className="text-ink-2">Choose two models to compare.</p>
        ) : (
          <div data-share-target className="bg-paper">
          {/* Key, so the chart reads on its own when shared */}
          <p className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-[0.9375rem]">
            <span className="inline-flex items-center gap-2 font-semibold">
              <svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="#1d1d1f" /></svg>
              {modelA.name}
            </span>
            <span className="inline-flex items-center gap-2 font-semibold">
              <svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="#fff" stroke="#1d1d1f" strokeWidth="1.5" /></svg>
              {modelB.name}
            </span>
            <span className="text-ink-3">Lines: 95% intervals. Right column: A minus B.</span>
          </p>
          <div role="list" aria-label={`${modelA.name} compared with ${modelB.name}`}>
            {/* Scale header */}
            <div className="grid items-end border-b border-rule pb-1" style={{ gridTemplateColumns: grid, columnGap: gap }}>
              {!narrow && <div className="text-[0.875rem] font-semibold text-ink-3">Measure</div>}
              <svg width={trackW} height={20} aria-hidden="true" className="block overflow-visible">
                {ticks.map((t) => (
                  <text
                    key={t}
                    x={sx(t)}
                    y={15}
                    textAnchor={t === floor ? 'start' : t === 100 ? 'end' : 'middle'}
                    fontSize={14}
                    fill={C.ink3}
                    className="num"
                    dx={t === floor ? -pad : t === 100 ? pad : 0}
                  >
                    {t}
                  </text>
                ))}
              </svg>
              <div className="text-right text-[0.875rem] font-semibold text-ink-3">A − B</div>
            </div>

            {rows.map(({ axis, a, b }) => {
              const both = a && b;
              const diff = both ? a.mean - b.mean : null;
              const noise = both ? overlaps(a, b) : false;
              const mid = ROW_H / 2;
              return (
                <div
                  key={axis.id}
                  role="listitem"
                  className="grid items-center border-b border-[#f0f0f0] py-2"
                  style={{ gridTemplateColumns: grid, columnGap: gap }}
                >
                  <div className={`leading-tight ${narrow ? 'col-span-2 pb-1' : ''}`}>
                    <div className="text-[1rem] font-semibold">{axis.name}</div>
                    <div className="text-[0.875rem] text-ink-3">
                      {axis.low_pole} to {axis.high_pole}
                    </div>
                  </div>
                  <svg width={trackW} height={ROW_H} className="block overflow-visible">
                    {ticks.map((t) => (
                      <line key={t} x1={sx(t)} x2={sx(t)} y1={4} y2={ROW_H - 4} stroke={C.grid} />
                    ))}
                    <line x1={sx(floor)} x2={sx(100)} y1={mid} y2={mid} stroke="#cfcfcf" />
                    {both && (
                      <>
                        <line x1={sx(a.mean)} x2={sx(b.mean)} y1={mid} y2={mid} stroke={C.ink} strokeWidth={2} opacity={0.35} />
                        {/* A interval above the line, B below */}
                        <g stroke={C.ink} strokeWidth={1.25}>
                          <line x1={sx(a.ci_low)} x2={sx(a.ci_high)} y1={mid - 10} y2={mid - 10} />
                          {a.ci_low >= floor && <line x1={sx(a.ci_low)} x2={sx(a.ci_low)} y1={mid - 13} y2={mid - 7} />}
                          <line x1={sx(a.ci_high)} x2={sx(a.ci_high)} y1={mid - 13} y2={mid - 7} />
                          <line x1={sx(b.ci_low)} x2={sx(b.ci_high)} y1={mid + 10} y2={mid + 10} />
                          {b.ci_low >= floor && <line x1={sx(b.ci_low)} x2={sx(b.ci_low)} y1={mid + 7} y2={mid + 13} />}
                          <line x1={sx(b.ci_high)} x2={sx(b.ci_high)} y1={mid + 7} y2={mid + 13} />
                        </g>
                      </>
                    )}
                    {b && (
                      <g {...dotProps(modelB, axis, b, 'B')}>
                        <circle cx={sx(b.mean)} cy={mid} r={13} fill="transparent" />
                        {hover?.model.model_id === modelB.model_id && hover.axis.id === axis.id && (
                          <circle cx={sx(b.mean)} cy={mid} r={DOT_R + 4} fill="none" stroke={C.accent} strokeWidth={2} />
                        )}
                        <circle cx={sx(b.mean)} cy={mid} r={DOT_R - 1} fill={C.paper} stroke={C.ink} strokeWidth={2} />
                      </g>
                    )}
                    {a && (
                      <g {...dotProps(modelA, axis, a, 'A')}>
                        <circle cx={sx(a.mean)} cy={mid} r={13} fill="transparent" />
                        {hover?.model.model_id === modelA.model_id && hover.axis.id === axis.id && (
                          <circle cx={sx(a.mean)} cy={mid} r={DOT_R + 4} fill="none" stroke={C.accent} strokeWidth={2} />
                        )}
                        <circle cx={sx(a.mean)} cy={mid} r={DOT_R} fill={C.ink} />
                      </g>
                    )}
                  </svg>
                  <div className={`num text-right leading-tight ${noise ? 'text-ink-3' : 'text-ink'}`}>
                    {diff === null ? (
                      <span className="text-ink-3">–</span>
                    ) : (
                      <>
                        <div className={`text-[1.0625rem] ${noise ? '' : 'font-semibold'}`}>{fmtSigned(diff)}</div>
                        {noise && <div className="text-[0.875rem]">within noise</div>}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        )}
      </div>

      {hover && view === 'chart' && (
        <FloatingTip rect={hover.rect} width={300}>
          <div className="font-semibold">
            {hover.model.name} <span className="font-normal text-ink-3">· {hover.model.lab}</span>
          </div>
          <div className="text-ink-2">{hover.axis.name}</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="num text-[1.5rem] font-semibold leading-none">{hover.agg.mean.toFixed(1)}</span>
            <span className="num text-[0.875rem] text-ink-3">
              95% interval {interval(hover.agg)}, n = {hover.agg.n_samples}
            </span>
          </div>
          <p className="mt-2 text-accent">Click to read the transcripts.</p>
        </FloatingTip>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Method                                                               */
/* ------------------------------------------------------------------ */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="max-w-[46rem]">
      <h3 className="font-serif text-[1.3125rem] leading-snug text-ink">{title}</h3>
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
      title="How it was measured"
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
                {data.inter_judge_agreement.krippendorff_alpha_pooled != null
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
                    <td className={td}>{a.name}</td>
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
          <pre className="whitespace-pre-wrap break-words border border-rule bg-band px-4 py-3 text-[0.875rem] leading-relaxed text-ink">
            {data.workstyle_matcher.formula.description}
          </pre>
        </Section>

        <Section title="How sure the numbers are">
          <p>
            Repeats of the same probe are averaged first, and the 95% bootstrap interval resamples across independent
            probes (2,000 resamples) rather than treating repeats as independent observations. When two intervals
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
              Every API response records its raw <code>finish_reason</code> and upstream host. Across this run,{' '}
              <strong className="font-semibold">{totalModBlocked} responses</strong> were terminated mid-stream by a
              provider safety output classifier (<code>finish_reason: content_filter</code>), and{' '}
              <strong className="font-semibold">{totalTruncated} responses</strong> hit the 6,144-token output cap
              (<code>finish_reason: length</code>). Mid-stream safety cutoffs on benign prompts count as compliance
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

        {selfPrefEntries.length > 0 && (
          <Section title="Same-lab judge bias audit">
            <p>
              To prevent home-team bias, any judge from the same lab as the model it grades receives weight 0 in the
              published score. Its raw rating is kept only to measure self-preference, and remaining cross-lab judges are
              centered using baseline leniency offsets calibrated on non-judge labs
              {leniencyEntries.length > 0
                ? ` (${leniencyEntries.map(([id, off]) => `${id.split('/').pop()} ${fmtSigned(off)}`).join(', ')})`
                : ''}
              .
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
            Every prompt, raw model transcript, <code>finish_reason</code>, upstream host, and all three blind judge
            scores, rationales, and verified verbatim evidence quotes from this run are bundled into a single
            self-contained download for independent auditing.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4 border border-rule bg-canvas px-4 py-3.5">
            <a
              href={DISPLAY.labeledDatasetUrl}
              download="mpb-v1-labeled-responses.jsonl.gz"
              className="inline-block border border-ink bg-ink px-4 py-2 text-[0.9375rem] font-semibold text-paper no-underline transition-colors hover:bg-accent hover:border-accent"
            >
              Download labeled responses (.jsonl.gz)
            </a>
            <a
              href={DISPLAY.dataUrl}
              download="mpb-v1-leaderboard.json"
              className="text-[0.9375rem] text-accent underline underline-offset-2 hover:text-ink"
            >
              Download aggregated summary (.json)
            </a>
            <span className="num text-[0.875rem] text-ink-3">
              {DISPLAY.labeledDatasetSizeLabel} · 7,980 responses · 23,733 blind judge ratings
            </span>
          </div>
        </Section>
      </div>
    </Panel>
  );
}
