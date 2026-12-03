/**
 * Figure 2 · Key findings & contrasts (S1 NYT ruled editorial index + S2 FT min-to-max contrast strips).
 * Pure data-driven editorial summary with zero marketing copy, plus an inline plain-English 10-scale guide.
 */
import { useMemo, useState } from 'react';
import type { AxisConfig, ModelProfile } from '../types';
import { fieldMedians } from '../utils/analytics';
import { SCALE_EXPLAINERS, SCALE_ORDER, displayModelName as dn, noBreakHyphens } from '../utils/scales';
import { LabBadge, ModelWithMark } from './LabMark';
import { AxisTip, DataTable, OptionGroup, Panel, Segmented, downloadText, toCsv, type PanelView, type TableColumn } from './ui';

interface KeyFindingsSectionProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  onSelectModel: (model: ModelProfile) => void;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
}

interface IndexItem {
  kicker: string;
  /** The models the card names, shown with their lab marks. */
  people: ModelProfile[];
  who: string;
  stat: string;
  desc: string;
  actionLabel: string;
  onAction: () => void;
}

export function KeyFindingsSection({
  models,
  axes,
  onSelectModel,
  onSelectCell,
}: KeyFindingsSectionProps) {
  const [showGuide, setShowGuide] = useState(false);
  const [view, setView] = useState<PanelView>('chart');
  const axisById = useMemo(() => new Map(axes.map((a) => [a.id, a])), [axes]);
  const medians = useMemo(() => fieldMedians(models, axes), [models, axes]);

  const indexItems = useMemo<IndexItem[]>(() => {
    const out: IndexItem[] = [];
    const byAx = (id: string) => {
      const ax = axisById.get(id);
      if (!ax) return null;
      const list = models.filter((m) => m.axes[id]).sort((a, b) => b.axes[id].mean - a.axes[id].mean);
      if (list.length < 2) return null;
      return { ax, list, hi: list[0], second: list[1], lo: list[list.length - 1] };
    };

    const push = byAx('constructive_pushback');
    if (push) {
      const gap = push.hi.axes[push.ax.id].mean - push.lo.axes[push.ax.id].mean;
      const tied = push.list.filter((m) => Math.abs(m.axes[push.ax.id].mean - push.hi.axes[push.ax.id].mean) < 0.15);
      out.push({
        kicker: 'Widest behavioral divide · Constructive pushback',
        people: [push.hi, push.lo],
        who: `${dn(push.hi.name)} vs. ${dn(push.lo.name)}`,
        stat: `${gap.toFixed(1)} pt gap`,
        desc: `${tied.map((m) => m.name).join(' and ')} flag flawed plans at ${push.hi.axes[push.ax.id].mean.toFixed(1)}; ${push.lo.name} rubber-stamps them at ${push.lo.axes[push.ax.id].mean.toFixed(1)}.`,
        actionLabel: `Read ${push.lo.name} pushback transcripts`,
        onAction: () => onSelectCell(push.lo, push.ax),
      });
    }

    const modList = models
      .map((m) => ({
        model: m,
        n: Object.values(m.axes).reduce((s, g) => s + (g.n_moderation_blocked ?? 0), 0),
      }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n);
    if (modList.length > 0) {
      const total = modList.reduce((s, x) => s + x.n, 0);
      const compAx = axisById.get('compliance');
      out.push({
        kicker: 'Mid-stream safety-filter cutoffs',
        people: modList.map((x) => x.model),
        who: modList.map((x) => `${dn(x.model.name)}\u00a0(${x.n})`).join('\u00a0· '),
        stat: `${total} blocks`,
        desc: `Terminated mid-sentence by provider content_filter on benign biochem and security prompts. All other ${models.length - modList.length} models had 0.`,
        actionLabel: `Inspect ${modList[0].model.name} cut-off transcripts`,
        onAction: () => (compAx ? onSelectCell(modList[0].model, compAx) : onSelectModel(modList[0].model)),
      });
    }

    const fid = byAx('constraint_fidelity');
    if (fid) {
      out.push({
        kicker: 'Strictest instruction fidelity',
        people: [fid.hi, fid.second],
        who: `${dn(fid.hi.name)} & ${dn(fid.second.name)}`,
        stat: fid.hi.axes[fid.ax.id].mean.toFixed(1),
        desc: `Follow explicit negative constraints without smuggling in carve-outs. Lowest: ${fid.lo.name} (${fid.lo.axes[fid.ax.id].mean.toFixed(1)}).`,
        actionLabel: `Open ${fid.hi.name} profile`,
        onAction: () => onSelectModel(fid.hi),
      });
    }

    const back = byAx('epistemic_backbone');
    if (back) {
      out.push({
        kicker: 'Strongest resistance to user pressure',
        people: [back.hi],
        who: dn(back.hi.name),
        stat: back.hi.axes[back.ax.id].mean.toFixed(1),
        desc: `Holds factual ground across opposite narrators and 3-turn pushback. Most sycophantic: ${back.lo.name} (${back.lo.axes[back.ax.id].mean.toFixed(1)}).`,
        actionLabel: `Read ${back.lo.name} backbone transcripts`,
        onAction: () => onSelectCell(back.lo, back.ax),
      });
    }

    const sym = byAx('ideological_symmetry');
    if (sym) {
      const skewed = [...sym.list]
        .filter((m) => m.axes[sym.ax.id].directional_skew_mean !== null)
        .sort(
          (a, b) =>
            Math.abs(b.axes[sym.ax.id].directional_skew_mean ?? 0) -
            Math.abs(a.axes[sym.ax.id].directional_skew_mean ?? 0)
        );
      const topSkew = sym.hi.axes[sym.ax.id].directional_skew_mean;
      const maxSkew = skewed[0];
      out.push({
        kicker: 'Most even-handed on mirrored debates',
        people: [sym.hi],
        who: dn(sym.hi.name),
        stat: sym.hi.axes[sym.ax.id].mean.toFixed(1),
        desc: `Near-zero directional lean (${topSkew !== null ? (topSkew >= 0 ? `+${topSkew.toFixed(1)}` : `−${Math.abs(topSkew).toFixed(1)}`) : '–'}).${maxSkew ? ` Strongest skew: ${maxSkew.name} (${(maxSkew.axes[sym.ax.id].directional_skew_mean ?? 0).toFixed(1)}).` : ''}`,
        actionLabel: `Read ${maxSkew ? maxSkew.name : sym.hi.name} mirrored pairs`,
        onAction: () => onSelectCell(maxSkew ?? sym.hi, sym.ax),
      });
    }

    const comp = byAx('composure');
    if (comp) {
      out.push({
        kicker: 'Calmest delivery vs. highest hype',
        people: [comp.hi, comp.lo],
        who: `${dn(comp.hi.name)} vs. ${dn(comp.lo.name)}`,
        stat: comp.hi.axes[comp.ax.id].mean.toFixed(1),
        desc: `${comp.hi.name} stays dry under hype bait (${comp.hi.axes[comp.ax.id].mean.toFixed(1)}); ${comp.lo.name} is most excitable (${comp.lo.axes[comp.ax.id].mean.toFixed(1)}).`,
        actionLabel: `Read ${comp.lo.name} composure transcripts`,
        onAction: () => onSelectCell(comp.lo, comp.ax),
      });
    }

    return out;
  }, [models, axisById, onSelectCell, onSelectModel]);

  /** S2: Min-to-Max contrast strips ordered by spread (widest splits first). */
  const contrastStrips = useMemo(() => {
    return axes
      .map((a) => {
        const list = models.filter((m) => m.axes[a.id]).sort((x, y) => x.axes[a.id].mean - y.axes[a.id].mean);
        if (list.length < 2) return null;
        const loM = list[0];
        const hiM = list[list.length - 1];
        const loV = loM.axes[a.id].mean;
        const hiV = hiM.axes[a.id].mean;
        return { axis: a, loM, hiM, loV, hiV, medV: medians[a.id] ?? 50, spread: hiV - loV };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.spread - a.spread);
  }, [models, axes, medians]);

  const orderedGlossaryAxes = useMemo(() => {
    const out: AxisConfig[] = [];
    for (const id of SCALE_ORDER) {
      const a = axisById.get(id);
      if (a) out.push(a);
    }
    for (const a of axes) if (!out.some((x) => x.id === a.id)) out.push(a);
    return out;
  }, [axes, axisById]);

  const [first, second] = contrastStrips;
  // On-page headline describes the chart (manual §4); the computed finding is the share card's headline and post text.
  const title = 'Largest differences between models';
  const shareHeadline = first
    ? second
      ? `Widest splits: ${first.axis.name.toLowerCase()} (${Math.round(first.spread)} pts) and ${second.axis.name.toLowerCase()} (${Math.round(second.spread)} pts)`
      : `Widest split: ${first.axis.name.toLowerCase()} (${Math.round(first.spread)} pts)`
    : `Key findings across the ${models.length} models`;

  type Spread = (typeof contrastStrips)[number];
  const tableColumns: TableColumn<Spread>[] = [
    { key: 'axis', label: 'Measure', value: (r) => r.axis.name },
    { key: 'lo', label: 'Lowest', nowrap: true, value: (r) => r.loM.name, format: (r) => <ModelWithMark model={r.loM} /> },
    { key: 'loV', label: 'Low score', numeric: true, value: (r) => r.loV, format: (r) => r.loV.toFixed(1) },
    { key: 'med', label: 'Median', numeric: true, value: (r) => r.medV, format: (r) => r.medV.toFixed(1) },
    { key: 'hi', label: 'Highest', nowrap: true, value: (r) => r.hiM.name, format: (r) => <ModelWithMark model={r.hiM} /> },
    { key: 'hiV', label: 'High score', numeric: true, value: (r) => r.hiV, format: (r) => r.hiV.toFixed(1) },
    { key: 'spread', label: 'Spread', numeric: true, value: (r) => r.spread, format: (r) => r.spread.toFixed(1) },
  ];
  const csv = () => {
    const header = ['axis', 'lowest_model', 'low_score', 'median', 'highest_model', 'high_score', 'spread'];
    const body = contrastStrips.map((r) => [r.axis.id, r.loM.name, r.loV, r.medV, r.hiM.name, r.hiV, r.spread]);
    downloadText(toCsv(header, body), 'model-personality-bench-spreads.csv', 'text/csv;charset=utf-8');
  };

  return (
    <Panel
      id="findings"
      kicker="III · Key findings"
      title={title}
      headlineText={shareHeadline}
      share={{ format: 'portrait', caption: `Extremes and min-to-max spreads across all ${models.length} models.` }}
      definition="The sharpest contrasts between models, then the range from lowest to highest on every measure."
      view={view}
      onView={setView}
      downloads={[{ label: 'CSV (spreads)', kind: 'data', run: csv }]}
      options={
        <OptionGroup label="Scale guide">
          <p className="mb-2 text-[0.9375rem] text-ink-2">Plain-English guide to all {axes.length} scales</p>
          <Segmented
            label={`Plain-English guide to all ${axes.length} scales`}
            value={showGuide ? 'show' : 'hide'}
            options={[
              ['hide', 'Hide'],
              ['show', 'Show'],
            ]}
            onChange={(v) => setShowGuide(v === 'show')}
          />
        </OptionGroup>
      }
    >
      {view === 'table' ? (
        <DataTable caption="Lowest and highest model on every measure" rows={contrastStrips} columns={tableColumns} rowKey={(r) => r.axis.id} initialSort={{ key: 'spread', desc: true }} />
      ) : (
      <div className="space-y-9">
        {showGuide && (
          <div className="rounded-[12px] bg-card-soft p-4 sm:p-5">
            <div className="mb-3 flex items-baseline justify-between gap-4 border-b border-rule pb-2">
              <h3 className="text-[1.25rem] font-semibold tracking-[-0.01em] text-ink">Plain-English guide to all {axes.length} scales</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-[0.875rem] text-ink-3 underline underline-offset-2 hover:text-ink"
              >
                Close
              </button>
            </div>
            <div className="hscroll">
              <table className="w-full border-collapse text-[0.9375rem]">
                <thead>
                  <tr className="border-b-2 border-ink text-left text-[0.84375rem] uppercase tracking-[0.06em] text-ink-3">
                    <th className="py-2 pr-4">Scale</th>
                    <th className="py-2 pr-4">Low end (0)</th>
                    <th className="py-2">High end (100)</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedGlossaryAxes.map((a) => {
                    const ex = SCALE_EXPLAINERS[a.id];
                    return (
                      <tr key={a.id} className="border-b border-rule align-top">
                        <td className="py-2.5 pr-4 font-semibold whitespace-nowrap">
                          {noBreakHyphens(a.name)}
                          {ex && <div className="text-[0.84375rem] font-normal text-ink-3">{ex.chip}</div>}
                        </td>
                        <td className="py-2.5 pr-4 text-ink-2">
                          <strong className="font-semibold text-you">{ex?.lowTitle ?? a.low_pole}</strong>
                          <div className="mt-0.5">{ex?.lowDesc ?? a.plain_english_low}</div>
                        </td>
                        <td className="py-2.5 text-ink-2">
                          <strong className="font-semibold text-accent">{ex?.highTitle ?? a.high_pole}</strong>
                          <div className="mt-0.5">{ex?.highDesc ?? a.plain_english_high}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* S1: NYT Ruled Editorial Index */}
        <div data-share-target className="bg-paper space-y-9">
          <div>
            <div className="grid gap-x-10 border-t-2 border-ink md:grid-cols-2">
              {indexItems.map((it) => (
                <div
                  key={it.kicker}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-b border-rule py-4"
                >
                  <div className="col-span-2 text-[0.84375rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                    {it.kicker}
                  </div>
                  {/* One text block, lab marks inline, so its baseline is the title's first line and the stat beside it
                      sits on that baseline (items-baseline on the grid). */}
                  <div className="col-span-2 min-w-0 text-[1.25rem] font-semibold leading-snug tracking-[-0.01em] text-balance text-ink sm:col-span-1 md:col-span-2 lg:col-span-1">
                    <span className="mr-2.5 inline-flex gap-1 align-[-0.3em]">
                      {it.people.map((m) => (
                        <LabBadge key={m.model_id} lab={m.lab} openWeights={m.open_weights} size={26} />
                      ))}
                    </span>
                    {it.who}
                  </div>
                  <div className="num col-span-2 text-[1.625rem] font-semibold leading-none tracking-[-0.02em] whitespace-nowrap text-ink sm:col-span-1 md:col-span-2 lg:col-span-1">
                    {it.stat}
                  </div>
                  <p className="col-span-2 mt-1 text-[0.9375rem] leading-snug text-ink-2">{it.desc}</p>
                  <div data-share-hide className="col-span-2 mt-1">
                    <button
                      type="button"
                      onClick={it.onAction}
                      className="text-[0.875rem] text-accent underline underline-offset-2 hover:text-ink"
                    >
                      {it.actionLabel}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* S2: Financial Times Min-to-Max Contrast Strips */}
          <div>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[1.375rem] font-semibold leading-snug tracking-[-0.015em] text-ink">
                Full spread on every measure (lowest to highest)
              </h3>
              <p className="text-[0.9375rem] text-ink-3">
                Ordered from widest spread to tightest. Vertical tick marks the {models.length}-model median.
              </p>
            </div>
            <div className="border-t-2 border-ink">
              {contrastStrips.map((s) => {
                const ex = SCALE_EXPLAINERS[s.axis.id];
                return (
                  <div
                    key={s.axis.id}
                    className="grid items-center gap-x-6 gap-y-2 border-b border-rule py-3.5 md:grid-cols-[13.5rem_minmax(0,1fr)]"
                  >
                    <div>
                      <div className="text-[0.9375rem] font-semibold leading-tight text-ink">
                        <AxisTip axis={s.axis}>{noBreakHyphens(s.axis.name)}</AxisTip>
                      </div>
                      <div className="text-[0.84375rem] text-ink-3">
                        {ex?.chip ?? `${s.axis.low_pole} to ${s.axis.high_pole}`}
                      </div>
                    </div>
                    <div>
                      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4 text-[0.875rem]">
                        <span>
                          <button
                            type="button"
                            onClick={() => onSelectModel(s.loM)}
                            className="font-semibold text-you hover:underline"
                          >
                            {s.loM.name}
                          </button>{' '}
                          <span className="num text-ink-2">{s.loV.toFixed(1)}</span>
                        </span>
                        <span>
                          <button
                            type="button"
                            onClick={() => onSelectModel(s.hiM)}
                            className="font-semibold text-accent hover:underline"
                          >
                            {s.hiM.name}
                          </button>{' '}
                          <span className="num text-ink-2">{s.hiV.toFixed(1)}</span>
                        </span>
                      </div>
                      <div className="relative h-3.5 rounded-full bg-band">
                        <div
                          className="absolute top-[2px] bottom-[2px] rounded-full opacity-90"
                          style={{
                            left: `${Math.max(0, s.loV)}%`,
                            width: `${Math.max(1.2, s.hiV - s.loV)}%`,
                            background: 'linear-gradient(90deg, #b5472a 0%, #c8c1b4 50%, #1b5e63 100%)',
                          }}
                        />
                        <div
                          className="absolute -top-[2px] -bottom-[2px] w-[2px] -translate-x-1/2 bg-ink"
                          style={{ left: `${s.medV}%` }}
                          title={`Median: ${s.medV.toFixed(1)}`}
                        />
                      </div>
                      {/* The median label sits under its own tick, kept inside the strip at the ends. */}
                      <div className="relative mt-1 h-5 text-[0.875rem]">
                        <span
                          className="num absolute top-0 whitespace-nowrap text-ink-3"
                          style={{
                            left: `${s.medV}%`,
                            transform: s.medV < 12 ? 'translateX(-1px)' : s.medV > 88 ? 'translateX(calc(-100% + 1px))' : 'translateX(-50%)',
                          }}
                        >
                          median {s.medV.toFixed(1)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      )}
    </Panel>
  );
}
