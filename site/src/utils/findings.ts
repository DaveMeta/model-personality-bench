/**
 * Headlines computed from the data (manual §4, §10b). Each returns plain text that stays true when the
 * payload changes; nothing here is hardcoded about any model.
 */
import type { AxisConfig, ModelProfile } from '../types';
import { median } from './analytics';

const fmt = (v: number) => Math.round(v).toString();

/** The measure with the widest spread across models, and the models at each end. */
export function heatmapFinding(models: ModelProfile[], axes: AxisConfig[]): string {
  let best: { axis: AxisConfig; lo: ModelProfile; hi: ModelProfile; range: number } | null = null;
  for (const axis of axes) {
    const scored = models.filter((m) => m.axes[axis.id]);
    if (scored.length < 2) continue;
    const sorted = [...scored].sort((a, b) => a.axes[axis.id].mean - b.axes[axis.id].mean);
    const lo = sorted[0];
    const hi = sorted[sorted.length - 1];
    const range = hi.axes[axis.id].mean - lo.axes[axis.id].mean;
    if (!best || range > best.range) best = { axis, lo, hi, range };
  }
  if (!best) return 'How each model behaves, measure by measure';
  const { axis, lo, hi } = best;
  return `Models differ most on ${axis.name.toLowerCase()}: ${hi.name} scores ${fmt(hi.axes[axis.id].mean)}, ${lo.name} ${fmt(lo.axes[axis.id].mean)}`;
}

/** Highest and lowest model on two measures combined. */
export function pairFinding(models: ModelProfile[], x: AxisConfig, y: AxisConfig): string {
  const scored = models.filter((m) => m.axes[x.id] && m.axes[y.id]);
  if (scored.length < 2) return `${x.name} against ${y.name}`;
  const sum = (m: ModelProfile) => m.axes[x.id].mean + m.axes[y.id].mean;
  const sorted = [...scored].sort((a, b) => sum(b) - sum(a));
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  return `Highest on ${x.name.toLowerCase()} and ${y.name.toLowerCase()} combined: ${top.name}. Lowest: ${bottom.name}`;
}

/** For the principal-component view: the measures that drive each component. */
export function pcaFinding(first: string | null, second: string | null): string {
  if (first && second) return `The two main directions the models spread out along track ${first.toLowerCase()} and ${second.toLowerCase()}`;
  return 'All ten measures compressed into one map';
}

/** Two models: the widest gap outside the noise. */
export function compareFinding(a: ModelProfile, b: ModelProfile, axes: AxisConfig[]): string {
  let best: { axis: AxisConfig; diff: number } | null = null;
  for (const axis of axes) {
    const ga = a.axes[axis.id];
    const gb = b.axes[axis.id];
    if (!ga || !gb) continue;
    const overlap = ga.ci_low <= gb.ci_high && gb.ci_low <= ga.ci_high;
    if (overlap) continue;
    const diff = ga.mean - gb.mean;
    if (!best || Math.abs(diff) > Math.abs(best.diff)) best = { axis, diff };
  }
  if (!best) return `${a.name} and ${b.name} are within the noise of each other on every measure`;
  const more = best.diff > 0 ? a : b;
  const less = best.diff > 0 ? b : a;
  return `${a.name} vs ${b.name}: the biggest gap is ${best.axis.name.toLowerCase()}, where ${more.name} scores ${fmt(
    Math.abs(best.diff)
  )} points higher than ${less.name}`;
}

/** One model: where it sits furthest above and below the median model. */
export function profileFinding(model: ModelProfile, models: ModelProfile[], axes: AxisConfig[]): string {
  let above: { axis: AxisConfig; d: number } | null = null;
  let below: { axis: AxisConfig; d: number } | null = null;
  for (const axis of axes) {
    const g = model.axes[axis.id];
    if (!g) continue;
    const med = median(models.map((m) => m.axes[axis.id]?.mean).filter((v): v is number => v !== undefined));
    const d = g.mean - med;
    if (d > 0 && (!above || d > above.d)) above = { axis, d };
    if (d < 0 && (!below || d < below.d)) below = { axis, d };
  }
  const parts: string[] = [];
  if (above) parts.push(`“${above.axis.high_pole}” (${above.axis.short_name} +${fmt(above.d)} vs. the median model)`);
  if (below) parts.push(`“${below.axis.low_pole}” (${below.axis.short_name} −${fmt(-below.d)})`);
  return parts.length ? `${model.name} leans ${parts.join(' and ')}` : `${model.name} sits at the median on every measure`;
}
