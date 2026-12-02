/**
 * Figure 2 · Key findings & contrasts (S1 NYT ruled editorial index + S2 FT min-to-max contrast strips).
 * Pure data-driven editorial summary with zero marketing copy, plus an inline plain-English 10-scale guide.
 */
import { useMemo, useState } from 'react';
import type { AxisConfig, ModelProfile } from '../types';
import { fieldMedians } from '../utils/analytics';
import { SCALE_EXPLAINERS, SCALE_ORDER } from '../utils/scales';
import { Panel } from './ui';

interface KeyFindingsSectionProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  onSelectModel: (model: ModelProfile) => void;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
}

interface IndexItem {
  kicker: string;
  who: string;
  stat: string;
  alert?: boolean;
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
        who: `${push.hi.name} vs. ${push.lo.name}`,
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
        who: modList.map((x) => `${x.model.name} (${x.n})`).join(' · '),
        stat: `${total} blocks`,
        alert: true,
        desc: `Terminated mid-sentence by provider content_filter on benign biochem and security prompts. All other ${models.length - modList.length} models had 0.`,
        actionLabel: `Inspect ${modList[0].model.name} cut-off transcripts`,
        onAction: () => (compAx ? onSelectCell(modList[0].model, compAx) : onSelectModel(modList[0].model)),
      });
    }

    const fid = byAx('constraint_fidelity');
    if (fid) {
      out.push({
        kicker: 'Strictest instruction fidelity',
        who: `${fid.hi.name} & ${fid.second.name}`,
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
        who: back.hi.name,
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
        who: sym.hi.name,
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
        who: `${comp.hi.name} vs. ${comp.lo.name}`,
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

  const headline = contrastStrips[0]
    ? `Widest splits: ${contrastStrips[0].axis.name.toLowerCase()} (${Math.round(contrastStrips[0].spread)} pts) and ${contrastStrips[1]?.axis.name.toLowerCase() ?? 'calibration'} (${Math.round(contrastStrips[1]?.spread ?? 0)} pts)`
    : 'Key findings across the 14 models';

  return (
    <Panel
      id="findings"
      figure="Figure 2 · Key findings & spreads"
      title={headline}
      headlineText={headline}
      share={{ format: 'portrait', caption: 'Extremes and min-to-max spreads across all 14 models.' }}
      definition="Where the models diverge most sharply, and the exact range from lowest to highest on every measure."
      controls={
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.9375rem]">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="text-accent underline underline-offset-4 hover:text-ink"
          >
            {showGuide ? 'Hide plain-English guide to all 10 scales' : 'What do all 10 scales mean? (Plain-English guide)'}
          </button>
        </div>
      }
    >
      <div className="space-y-9">
        {showGuide && (
          <div className="border border-rule bg-canvas p-4 sm:p-5">
            <div className="mb-3 flex items-baseline justify-between gap-4 border-b border-rule pb-2">
              <h3 className="font-serif text-[1.25rem] text-ink">Plain-English guide to all 10 scales</h3>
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
                  <tr className="border-b-2 border-ink text-left text-[0.8125rem] uppercase tracking-[0.06em] text-ink-3">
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
                          {a.name}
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
                  <div className="col-span-2 text-[0.8125rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                    {it.kicker}
                  </div>
                  <div className="font-serif text-[1.25rem] leading-snug text-ink">{it.who}</div>
                  <div
                    className={`num font-serif text-[1.625rem] leading-none ${
                      it.alert ? 'text-you' : 'text-accent'
                    }`}
                  >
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
              <h3 className="font-serif text-[1.375rem] leading-snug text-ink">
                Full spread on every measure (lowest to highest)
              </h3>
              <p className="text-[0.9375rem] text-ink-3">
                Ordered from widest spread to tightest. Vertical tick marks the 14-model median.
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
                      <div className="text-[0.9375rem] font-semibold leading-tight text-ink">{s.axis.name}</div>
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
                        <span className="num text-ink-3">median {s.medV.toFixed(1)}</span>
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
                          className="absolute -top-[2px] -bottom-[2px] w-[2px] bg-ink"
                          style={{ left: `${s.medV}%` }}
                          title={`Median: ${s.medV.toFixed(1)}`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
