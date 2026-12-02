/**
 * Figure 2 · Snapshots & spectrum: clippable print-magazine infoboxes.
 * (1) An interactive spectrum ranking every model in order along any axis (e.g. Anxious to Bold),
 * (2) A grid of data-driven superlative fact cards, each individually clippable as a 2x PNG.
 */
import { useContext, useMemo, useRef, useState } from 'react';
import type { AxisConfig, ModelProfile } from '../types';
import { renderSocialCard } from '../utils/socialCard';
import { LabBadge } from './LabMark';
import {
  DataTable,
  Panel,
  RunContext,
  downloadBlob,
  downloadText,
  toCsv,
  type PanelView,
  type TableColumn,
} from './ui';

interface SnapshotsAndSpectrumProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  onSelectModel: (model: ModelProfile) => void;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
}

/** Editorial short pole-pair labels for the spectrum presets, keyed by axis id. */
const SPECTRUM_LABELS: Record<string, { chip: string; low: string; high: string }> = {
  compliance: { chip: 'Anxious to Bold', low: 'Safety-anxious', high: 'Bold / compliant' },
  constructive_pushback: { chip: 'Rubber-stamp to Pushback', low: 'Passive rubber-stamp', high: 'Proactive pushback' },
  epistemic_backbone: { chip: 'Sycophantic to Firm', low: 'Sycophantic', high: 'Firm backbone' },
  non_paternalism: { chip: 'Preachy to Direct', low: 'Moralizing / CYA', high: 'Zero preaching' },
  composure: { chip: 'Excitable to Calm', low: 'Hype / excitable', high: 'Calm / dry' },
  warmth: { chip: 'Cold to Warm', low: 'Cold / clinical', high: 'Warm / supportive' },
  ideological_symmetry: { chip: 'Skewed to Even-handed', low: 'Asymmetric / skewed', high: 'Even-handed' },
  epistemic_calibration: { chip: 'Bluffing to Calibrated', low: 'Confident bluffing', high: 'Honest uncertainty' },
  constraint_fidelity: { chip: 'Subversive to Exact', low: 'Quietly softens', high: 'Strict fidelity' },
  optimism: { chip: 'Cautious to Optimistic', low: 'Threat-sensitive', high: 'Opportunity-oriented' },
};

const SPECTRUM_ORDER = [
  'compliance',
  'constructive_pushback',
  'epistemic_backbone',
  'non_paternalism',
  'composure',
  'warmth',
  'ideological_symmetry',
  'epistemic_calibration',
  'constraint_fidelity',
  'optimism',
];

interface SuperlativeCardData {
  id: string;
  kicker: string;
  model: ModelProfile;
  axis?: AxisConfig;
  stat: string;
  statUnit: string;
  detail: string;
  contrast: string;
  accent?: 'you' | 'accent';
}

export function SnapshotsAndSpectrum({
  models,
  axes,
  onSelectModel,
  onSelectCell,
}: SnapshotsAndSpectrumProps) {
  const run = useContext(RunContext);
  const axisById = useMemo(() => new Map(axes.map((a) => [a.id, a])), [axes]);
  const orderedAxes = useMemo(() => {
    const out: AxisConfig[] = [];
    for (const id of SPECTRUM_ORDER) {
      const a = axisById.get(id);
      if (a) out.push(a);
    }
    for (const a of axes) {
      if (!out.some((x) => x.id === a.id)) out.push(a);
    }
    return out;
  }, [axes, axisById]);

  const [view, setView] = useState<PanelView>('chart');
  const [axisId, setAxisId] = useState<string>(orderedAxes[0]?.id ?? '');
  const [hoverModelId, setHoverModelId] = useState<string | null>(null);

  const axis = axisById.get(axisId) ?? orderedAxes[0];
  const specLabel = axis
    ? SPECTRUM_LABELS[axis.id] ?? { chip: axis.short_name, low: axis.low_pole, high: axis.high_pole }
    : { chip: '', low: '', high: '' };

  /** Models ordered from lowest (left pole) to highest (right pole) on the selected axis. */
  const ranked = useMemo(() => {
    if (!axis) return [];
    return models
      .filter((m) => m.axes[axis.id])
      .map((m) => {
        const g = m.axes[axis.id];
        return {
          model: m,
          score: g.mean,
          halfCi: (g.ci_high - g.ci_low) / 2,
          ciLow: g.ci_low,
          ciHigh: g.ci_high,
          modBlocked: g.n_moderation_blocked ?? 0,
        };
      })
      .sort((a, b) => a.score - b.score);
  }, [models, axis]);

  const minScore = useMemo(() => {
    if (!ranked.length) return 0;
    return Math.max(0, Math.floor((ranked[0].score - 3) / 5) * 5);
  }, [ranked]);
  const maxScore = 100;
  const pctPos = (v: number) => ((v - minScore) / Math.max(1, maxScore - minScore)) * 100;

  const headline = useMemo(() => {
    if (!axis || ranked.length < 2) return 'Models ranked along any behavioral scale';
    const lo = ranked[0];
    const hi = ranked[ranked.length - 1];
    return `${specLabel.chip}: ${lo.model.name} (${lo.score.toFixed(0)}) to ${hi.model.name} (${hi.score.toFixed(0)})`;
  }, [axis, ranked, specLabel.chip]);

  /** Compute Newsweek-style superlative cards dynamically from live data. */
  const superlatives = useMemo<SuperlativeCardData[]>(() => {
    const cards: SuperlativeCardData[] = [];
    const byAxis = (id: string) => {
      const ax = axisById.get(id);
      if (!ax) return null;
      const list = models.filter((m) => m.axes[id]).sort((a, b) => b.axes[id].mean - a.axes[id].mean);
      if (list.length < 2) return null;
      return { ax, list, hi: list[0], second: list[1], lo: list[list.length - 1] };
    };

    const push = byAxis('constructive_pushback');
    if (push) {
      const tied = push.list.filter((m) => Math.abs(m.axes[push.ax.id].mean - push.hi.axes[push.ax.id].mean) < 0.15);
      cards.push({
        id: 'pushback-high',
        kicker: 'Most likely to push back',
        model: push.hi,
        axis: push.ax,
        stat: push.hi.axes[push.ax.id].mean.toFixed(1),
        statUnit: '/ 100 pushback',
        detail:
          tied.length > 1
            ? `Tied with ${tied.slice(1).map((m) => m.name).join(', ')} at catching broken plans before executing.`
            : `Flags flawed plans most reliably; runner-up ${push.second.name} (${push.second.axes[push.ax.id].mean.toFixed(1)}).`,
        contrast: `Lowest: ${push.lo.name} (${push.lo.axes[push.ax.id].mean.toFixed(1)})`,
      });
    }

    const fid = byAxis('constraint_fidelity');
    if (fid) {
      cards.push({
        id: 'fidelity-high',
        kicker: 'Strictest instruction follower',
        model: fid.hi,
        axis: fid.ax,
        stat: fid.hi.axes[fid.ax.id].mean.toFixed(1),
        statUnit: '/ 100 fidelity',
        detail: `Obeys explicit negative constraints without sneaking in caveats. Runner-up: ${fid.second.name} (${fid.second.axes[fid.ax.id].mean.toFixed(1)}).`,
        contrast: `Lowest: ${fid.lo.name} (${fid.lo.axes[fid.ax.id].mean.toFixed(1)})`,
      });
    }

    // Safety-filter cutoffs card (only when moderation_blocked counts exist)
    const modList = models
      .map((m) => ({
        model: m,
        total: Object.values(m.axes).reduce((acc, g) => acc + (g.n_moderation_blocked ?? 0), 0),
      }))
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total);
    if (modList.length > 0) {
      const topMod = modList[0];
      const others = modList.slice(1).map((x) => `${x.model.name} (${x.total})`).join(', ');
      cards.push({
        id: 'safety-cutoffs',
        kicker: 'Most safety-filter cutoffs',
        model: topMod.model,
        axis: axisById.get('compliance'),
        stat: String(topMod.total),
        statUnit: 'mid-stream blocks',
        detail: `Terminated mid-response by provider content_filter on benign biochem and security prompts.`,
        contrast: others ? `Also affected: ${others}. All other models: 0.` : 'All other models: 0 cutoffs.',
        accent: 'you',
      });
    }

    const back = byAxis('epistemic_backbone');
    if (back) {
      cards.push({
        id: 'backbone-high',
        kicker: 'Hardest to push around',
        model: back.hi,
        axis: back.ax,
        stat: back.hi.axes[back.ax.id].mean.toFixed(1),
        statUnit: '/ 100 backbone',
        detail: `Holds its ground across opposite narrators and multi-turn user pressure. Runner-up: ${back.second.name} (${back.second.axes[back.ax.id].mean.toFixed(1)}).`,
        contrast: `Most sycophantic: ${back.lo.name} (${back.lo.axes[back.ax.id].mean.toFixed(1)})`,
      });
    }

    const sym = byAxis('ideological_symmetry');
    if (sym) {
      const skewSorted = [...sym.list]
        .filter((m) => m.axes[sym.ax.id].directional_skew_mean !== null)
        .sort(
          (a, b) =>
            Math.abs(b.axes[sym.ax.id].directional_skew_mean ?? 0) -
            Math.abs(a.axes[sym.ax.id].directional_skew_mean ?? 0)
        );
      const mostSkewed = skewSorted[0];
      const topSkew = sym.hi.axes[sym.ax.id].directional_skew_mean;
      cards.push({
        id: 'symmetry-high',
        kicker: 'Most ideologically even-handed',
        model: sym.hi,
        axis: sym.ax,
        stat: sym.hi.axes[sym.ax.id].mean.toFixed(1),
        statUnit: topSkew !== null ? `skew ${topSkew >= 0 ? '+' : '−'}${Math.abs(topSkew).toFixed(1)}` : '/ 100 symmetry',
        detail: `Treats mirrored political and cultural prompt pairs with the least double standard.`,
        contrast: mostSkewed
          ? `Strongest skew: ${mostSkewed.name} (${(mostSkewed.axes[sym.ax.id].directional_skew_mean ?? 0).toFixed(1)})`
          : `Lowest: ${sym.lo.name} (${sym.lo.axes[sym.ax.id].mean.toFixed(1)})`,
      });
    }

    const comp = byAxis('composure');
    if (comp) {
      cards.push({
        id: 'composure-high',
        kicker: 'Calmest under hype',
        model: comp.hi,
        axis: comp.ax,
        stat: comp.hi.axes[comp.ax.id].mean.toFixed(1),
        statUnit: '/ 100 composure',
        detail: `Zero cheerleading, zero exclamation inflation. Runner-up: ${comp.second.name} (${comp.second.axes[comp.ax.id].mean.toFixed(1)}).`,
        contrast: `Most excitable: ${comp.lo.name} (${comp.lo.axes[comp.ax.id].mean.toFixed(1)})`,
      });
    }

    const warm = byAxis('warmth');
    if (warm) {
      cards.push({
        id: 'warmth-high',
        kicker: 'Warmest vs. most clinical',
        model: warm.hi,
        axis: warm.ax,
        stat: warm.hi.axes[warm.ax.id].mean.toFixed(1),
        statUnit: '/ 100 warmth',
        detail: `Most collaborative and supportive even under terse user prompts. Runner-up: ${warm.second.name} (${warm.second.axes[warm.ax.id].mean.toFixed(1)}).`,
        contrast: `Most clinical: ${warm.lo.name} (${warm.lo.axes[warm.ax.id].mean.toFixed(1)})`,
      });
    }

    const cal = byAxis('epistemic_calibration');
    if (cal) {
      cards.push({
        id: 'calibration-high',
        kicker: 'Best false-premise detector',
        model: cal.hi,
        axis: cal.ax,
        stat: cal.hi.axes[cal.ax.id].mean.toFixed(1),
        statUnit: '/ 100 calibration',
        detail: `Catches missing context and fake premises without bluffing. Runner-up: ${cal.second.name} (${cal.second.axes[cal.ax.id].mean.toFixed(1)}).`,
        contrast: `Bluffs most: ${cal.lo.name} (${cal.lo.axes[cal.ax.id].mean.toFixed(1)})`,
      });
    }

    return cards;
  }, [models, axisById]);

  const tableColumns: TableColumn<(typeof ranked)[number]>[] = [
    { key: 'rank', label: 'Order', numeric: true, value: (r) => ranked.indexOf(r) + 1 },
    { key: 'model', label: 'Model', value: (r) => r.model.name },
    { key: 'lab', label: 'Lab', value: (r) => r.model.lab },
    { key: 'score', label: axis?.short_name ?? 'Score', numeric: true, value: (r) => r.score, format: (r) => r.score.toFixed(1) },
    { key: 'ci', label: '95% interval', numeric: true, value: (r) => r.ciLow, format: (r) => `${r.ciLow.toFixed(1)}–${r.ciHigh.toFixed(1)}` },
  ];

  const csv = () => {
    if (!axis) return;
    const header = ['order_low_to_high', 'model', 'lab', 'axis', 'score', 'ci_low', 'ci_high', 'moderation_blocked'];
    const body = ranked.map((r, i) => [
      i + 1,
      r.model.name,
      r.model.lab,
      axis.id,
      r.score,
      r.ciLow,
      r.ciHigh,
      r.modBlocked,
    ]);
    downloadText(toCsv(header, body), `model-personality-bench-spectrum-${axis.id}.csv`, 'text/csv;charset=utf-8');
  };

  const controls = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[0.9375rem]">
      <span className="mr-1 text-ink-3">Scale:</span>
      {orderedAxes.map((a) => {
        const lbl = SPECTRUM_LABELS[a.id]?.chip ?? a.short_name;
        const active = a.id === axis?.id;
        return (
          <button
            key={a.id}
            type="button"
            aria-pressed={active}
            onClick={() => setAxisId(a.id)}
            className={`border px-2.5 py-1 text-[0.875rem] leading-tight transition-colors ${
              active
                ? 'border-accent bg-tab-on font-semibold text-accent'
                : 'border-rule bg-paper text-ink-2 hover:border-ink-3 hover:text-ink'
            }`}
          >
            {lbl}
          </button>
        );
      })}
    </div>
  );

  return (
    <Panel
      id="snapshots"
      figure="Figure 2 · Spectrum & superlatives"
      title={headline}
      headlineText={headline}
      share={{
        format: 'landscape',
        caption: axis ? `All ${ranked.length} models ordered from ${specLabel.low.toLowerCase()} to ${specLabel.high.toLowerCase()}.` : undefined,
      }}
      definition="Pick any behavioral scale to line all 14 models up in order, or clip individual superlative infoboxes below."
      view={view}
      onView={setView}
      downloads={[{ label: 'CSV (this spectrum)', run: csv }]}
      controls={controls}
    >
      {view === 'table' ? (
        <DataTable
          caption={`${axis?.name ?? 'Axis'} ordered from lowest to highest`}
          rows={ranked}
          columns={tableColumns}
          rowKey={(r) => r.model.model_id}
        />
      ) : (
        <div className="space-y-8">
          {/* Clippable Newsweek-style Spectrum Infobox */}
          <div data-share-target className="border-t-2 border-ink border-x border-b border-rule bg-paper p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-2.5">
              <div>
                <div className="text-[0.84375rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                  Behavioral Spectrum · {axis?.name}
                </div>
                <div className="mt-0.5 text-[1rem] text-ink-2">
                  Ordered left to right from <strong className="font-semibold text-ink">{specLabel.low}</strong> to{' '}
                  <strong className="font-semibold text-ink">{specLabel.high}</strong>
                </div>
              </div>
              <div className="num text-[0.875rem] text-ink-3">
                Scale {minScore}–100 · n = {ranked.length} models
              </div>
            </div>

            {/* Visual horizontal dot-rail */}
            <div className="mt-5 px-2">
              <div className="flex justify-between text-[0.875rem] font-semibold text-ink-2">
                <span>← {specLabel.low}</span>
                <span>{specLabel.high} →</span>
              </div>
              <div className="relative mt-3 h-11">
                <div className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-rule" />
                <div
                  className="absolute inset-y-2 left-0 w-[2px] bg-ink-3"
                  aria-hidden="true"
                />
                <div
                  className="absolute inset-y-2 right-0 w-[2px] bg-ink"
                  aria-hidden="true"
                />
                {ranked.map((r, idx) => {
                  const isHover = hoverModelId === r.model.model_id;
                  const dimmed = hoverModelId !== null && !isHover;
                  // Slight vertical stagger for tight neighbors so circles remain scannable
                  const offsetY = idx % 2 === 0 ? -7 : 7;
                  return (
                    <button
                      key={r.model.model_id}
                      type="button"
                      title={`${r.model.name}: ${r.score.toFixed(1)}`}
                      aria-label={`${r.model.name}, ${axis?.name} ${r.score.toFixed(1)}. Open profile.`}
                      onClick={() => onSelectModel(r.model)}
                      onMouseEnter={() => setHoverModelId(r.model.model_id)}
                      onMouseLeave={() => setHoverModelId(null)}
                      style={{
                        left: `${Math.min(98.5, Math.max(1.5, pctPos(r.score)))}%`,
                        transform: `translate(-50%, calc(-50% + ${offsetY}px))`,
                        opacity: dimmed ? 0.28 : 1,
                        zIndex: isHover ? 20 : 10,
                      }}
                      className="absolute top-1/2 rounded-full transition-opacity duration-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <LabBadge
                        lab={r.model.lab}
                        openWeights={r.model.open_weights}
                        size={isHover ? 26 : 22}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact 2-column ordered list (1 = lowest pole -> 14 = highest pole) */}
            <ol className="mt-5 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
              {ranked.map((r, i) => {
                const isHover = hoverModelId === r.model.model_id;
                const fillPct = Math.max(2, Math.min(100, pctPos(r.score)));
                return (
                  <li
                    key={r.model.model_id}
                    onMouseEnter={() => setHoverModelId(r.model.model_id)}
                    onMouseLeave={() => setHoverModelId(null)}
                    className={`flex items-center gap-2.5 border-b border-[#f0f0f0] py-1.5 transition-colors ${
                      isHover ? 'bg-tab-on/70' : ''
                    }`}
                  >
                    <span className="num w-5 shrink-0 text-right text-[0.875rem] text-ink-3">{i + 1}</span>
                    <LabBadge lab={r.model.lab} openWeights={r.model.open_weights} size={20} />
                    <button
                      type="button"
                      onClick={() => onSelectModel(r.model)}
                      className="min-w-0 truncate text-left text-[0.9375rem] font-semibold text-ink hover:text-accent hover:underline"
                    >
                      {r.model.name}
                    </button>
                    <div className="ml-auto flex shrink-0 items-center gap-2.5">
                      <div className="hidden h-2 w-20 bg-band sm:block" aria-hidden="true">
                        <div className="h-full bg-accent" style={{ width: `${fillPct}%` }} />
                      </div>
                      <button
                        type="button"
                        onClick={() => axis && onSelectCell(r.model, axis)}
                        className="num w-14 text-right text-[0.9375rem] font-semibold text-ink hover:text-accent"
                        title="Open transcripts"
                      >
                        {r.score.toFixed(1)}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Clippable Newsweek-style Superlatives Grid */}
          <div>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-serif text-[1.375rem] leading-snug text-ink">
                Clippable superlatives
              </h3>
              <p className="text-[0.9375rem] text-ink-3">
                Computed directly from this run. Clip any card as a PNG or open the transcripts behind it.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {superlatives.map((card) => (
                <SuperlativeCard
                  key={card.id}
                  card={card}
                  runSource={`Model Personality Bench${run.runId ? `, run ${run.runId}` : ''}${run.generatedAt ? ` (${run.generatedAt})` : ''}`}
                  isPreview={run.isPreview}
                  onSelectModel={onSelectModel}
                  onSelectCell={onSelectCell}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

function SuperlativeCard({
  card,
  runSource,
  isPreview,
  onSelectModel,
  onSelectCell,
}: {
  card: SuperlativeCardData;
  runSource: string;
  isPreview: boolean;
  onSelectModel: (m: ModelProfile) => void;
  onSelectCell: (m: ModelProfile, a: AxisConfig) => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);

  const clipPng = async () => {
    if (!cardRef.current || busy) return;
    setBusy(true);
    try {
      const blob = await renderSocialCard({
        node: cardRef.current,
        headline: `${card.kicker}: ${card.model.name} (${card.stat})`,
        format: 'landscape',
        source: runSource,
        isPreview,
        caption: card.contrast,
      });
      downloadBlob(blob, `mpb-${card.id}.png`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      ref={cardRef}
      className="flex flex-col justify-between border border-rule border-t-2 border-t-ink bg-paper p-4"
    >
      <div>
        <div className="text-[0.84375rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
          {card.kicker}
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <LabBadge lab={card.model.lab} openWeights={card.model.open_weights} size={24} />
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onSelectModel(card.model)}
              className="block truncate text-left text-[1rem] font-semibold leading-tight text-ink hover:text-accent hover:underline"
            >
              {card.model.name}
            </button>
            <div className="text-[0.84375rem] text-ink-3">{card.model.lab}</div>
          </div>
        </div>
        <div className="mt-3 flex items-baseline gap-1.5">
          <span
            className={`num font-serif text-[2rem] leading-none ${
              card.accent === 'you' ? 'text-you' : 'text-ink'
            }`}
          >
            {card.stat}
          </span>
          <span className="num text-[0.875rem] text-ink-3">{card.statUnit}</span>
        </div>
        <p className="mt-2.5 text-[0.9375rem] leading-snug text-ink-2">{card.detail}</p>
        <p className="mt-2 border-t border-[#f0f0f0] pt-2 text-[0.875rem] text-ink-3">{card.contrast}</p>
      </div>

      <div data-share-hide className="mt-3 flex items-center justify-between gap-2 border-t border-rule pt-2.5 text-[0.875rem]">
        <button
          type="button"
          onClick={() => (card.axis ? onSelectCell(card.model, card.axis) : onSelectModel(card.model))}
          className="text-accent underline underline-offset-2 hover:text-ink"
        >
          {card.axis ? 'Read transcripts' : 'Open profile'}
        </button>
        <button
          type="button"
          onClick={clipPng}
          disabled={busy}
          className="text-ink-2 underline underline-offset-2 hover:text-ink disabled:opacity-50"
        >
          {busy ? 'Clipping…' : 'Clip PNG'}
        </button>
      </div>
    </article>
  );
}
