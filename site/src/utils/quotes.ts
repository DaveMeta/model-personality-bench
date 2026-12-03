/**
 * The relative caption under a model's name in the drawer: the measure where it sits furthest from the median
 * model. (The "in its own words" quote that used to live here was removed with the quote block, David 2026-12-02.)
 */
import type { AxisConfig, ModelProfile } from '../types';
import { median as medianOf } from './analytics';

export interface Distinct {
  axis: AxisConfig;
  score: number;
  median: number;
  diff: number;
}

/** The axis where a model sits furthest from the median model. */
export function mostDistinct(model: ModelProfile, models: ModelProfile[], axes: AxisConfig[]): Distinct | null {
  let best: Distinct | null = null;
  for (const axis of axes) {
    const own = model.axes[axis.id];
    if (!own) continue;
    const field = models.map((m) => m.axes[axis.id]?.mean).filter((v): v is number => typeof v === 'number');
    const median = medianOf(field);
    const diff = own.mean - median;
    if (!best || Math.abs(diff) > Math.abs(best.diff)) best = { axis, score: own.mean, median, diff };
  }
  return best;
}

/** "Composure: 98, higher than most (median 88)." */
export function relativeCaption(d: Distinct): string {
  const dir = d.diff >= 0 ? 'higher' : 'lower';
  return `${d.axis.name}: ${Math.round(d.score)}, ${dir} than most (median ${Math.round(d.median)}).`;
}
