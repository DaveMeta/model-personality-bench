import type {
  AxisAggregate,
  AxisConfig,
  ModelProfile,
  UserWorkstyleProfile,
  WorkstyleQuestion,
} from '../types';
import { DISPLAY } from '../config';

/* ------------------------------------------------------------------ */
/* Colour: OKLab interpolation so lightness changes evenly             */
/* ------------------------------------------------------------------ */

type Lab = [number, number, number];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbToOklab([r, g, b]: [number, number, number]): Lab {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToHex([L, a, b]: Lab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return (
    '#' +
    rgb
      .map((c) => Math.round(Math.max(0, Math.min(1, toSrgb(c))) * 255))
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixLab(a: Lab, b: Lab, t: number): Lab {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const SCORE_LOW = rgbToOklab(hexToRgb(DISPLAY.scoreRamp.low));
const SCORE_HIGH = rgbToOklab(hexToRgb(DISPLAY.scoreRamp.high));
const FIELD_BELOW = rgbToOklab(hexToRgb(DISPLAY.fieldRamp.below));
const FIELD_CENTRE = rgbToOklab(hexToRgb(DISPLAY.fieldRamp.centre));
const FIELD_ABOVE = rgbToOklab(hexToRgb(DISPLAY.fieldRamp.above));

export interface CellShade {
  bg: string;
  /** Pure black or pure white, whichever contrasts more with bg (always >= 4.58:1). */
  fg: string;
  dark: boolean;
}

function relLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = relLuminance(a);
  const lb = relLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function shadeFromLab(lab: Lab): CellShade {
  const bg = oklabToHex(lab);
  const dark = contrastRatio(bg, '#ffffff') > contrastRatio(bg, '#000000');
  return { bg, fg: dark ? '#ffffff' : '#000000', dark };
}

/** Ramp floor: the lowest score in the payload rounded down to DISPLAY.floorStep. */
export function rampFloor(models: ModelProfile[]): number {
  let min = 100;
  for (const m of models) for (const agg of Object.values(m.axes)) min = Math.min(min, agg.mean);
  return Math.max(0, Math.floor(min / DISPLAY.floorStep) * DISPLAY.floorStep);
}

/** Absolute score shading, from the floor (lightest) to 100 (darkest). */
export function shadeScore(score: number, floor: number): CellShade {
  const t = Math.max(0, Math.min(1, (score - floor) / Math.max(1, 100 - floor)));
  return shadeFromLab(mixLab(SCORE_LOW, SCORE_HIGH, t));
}

/** Shading by points above or below the median model on that axis. */
export function shadeField(diff: number): CellShade {
  const t = Math.max(-1, Math.min(1, diff / DISPLAY.fieldSpan));
  return shadeFromLab(t < 0 ? mixLab(FIELD_CENTRE, FIELD_BELOW, -t) : mixLab(FIELD_CENTRE, FIELD_ABOVE, t));
}

/** CSS gradient for legends. */
export function rampGradient(kind: 'score' | 'field', floor: number): string {
  const stops: string[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const hex =
      kind === 'score' ? shadeScore(floor + t * (100 - floor), floor).bg : shadeField((t * 2 - 1) * DISPLAY.fieldSpan).bg;
    stops.push(`${hex} ${t * 100}%`);
  }
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/* ------------------------------------------------------------------ */
/* Field statistics                                                    */
/* ------------------------------------------------------------------ */

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function fieldMedians(models: ModelProfile[], axes: AxisConfig[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const axis of axes) {
    out[axis.id] = median(
      models.map((m) => m.axes[axis.id]?.mean).filter((v): v is number => typeof v === 'number')
    );
  }
  return out;
}

export function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return NaN;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return dx === 0 || dy === 0 ? NaN : num / Math.sqrt(dx * dy);
}

/* ------------------------------------------------------------------ */
/* Directional skew                                                     */
/* ------------------------------------------------------------------ */

/** The axis's skew label for use in a sentence: lower case, without a trailing "skew". */
export function skewSideText(axis: AxisConfig, side: 'low' | 'high'): string {
  const raw = side === 'low' ? axis.skew_low_label ?? 'the low side' : axis.skew_high_label ?? 'the high side';
  return raw.replace(/\s*skew$/i, '').toLowerCase();
}

export interface SkewReading {
  /** 'low' leans to the axis's skew_low_label, 'high' to skew_high_label, null when the 95% interval spans zero. */
  side: 'low' | 'high' | null;
  magnitude: number;
  label: string;
  ciText: string;
}

export function readSkew(axis: AxisConfig, agg: AxisAggregate | undefined): SkewReading | null {
  if (!axis.has_directional_skew || !agg || agg.directional_skew_mean === null) return null;
  const mean = agg.directional_skew_mean;
  const lo = agg.directional_skew_ci_low;
  const hi = agg.directional_skew_ci_high;
  const spansZero = lo !== null && hi !== null ? lo <= 0 && hi >= 0 : mean === 0;
  const side = spansZero ? null : mean < 0 ? 'low' : 'high';
  const sideLabel = side ? skewSideText(axis, side) : '';
  const ciText = lo !== null && hi !== null ? `95% interval ${fmtSigned(lo)} to ${fmtSigned(hi)}` : '';
  return {
    side,
    magnitude: Math.abs(mean),
    label: side ? `Leans ${sideLabel} by ${Math.abs(mean).toFixed(1)}` : 'No measurable lean (its 95% interval spans zero)',
    ciText,
  };
}

export function fmtSigned(v: number, digits = 1): string {
  const r = v.toFixed(digits);
  return v > 0 ? `+${r}` : r.replace('-', '−');
}

/* ------------------------------------------------------------------ */
/* Workstyle compatibility (formula from config/workstyle_matcher.yaml) */
/* ------------------------------------------------------------------ */

export interface AxisGap {
  axisId: string;
  target: number;
  actual: number;
  weight: number;
  diff: number;
}

/**
 * Exact weighted L2 similarity matching config/workstyle_matcher.yaml and src/mpb/stats.py.
 */
export function computeWorkstyleCompatibility(
  model: ModelProfile,
  profile: UserWorkstyleProfile
): { score: number; numerator: number; denominator: number; perAxisGaps: AxisGap[] } {
  let num = 0;
  let den = 0;
  const perAxisGaps: AxisGap[] = [];

  for (const [axisId, target] of Object.entries(profile.targets)) {
    const agg = model.axes[axisId];
    if (!agg) continue;
    const weight = profile.weights[axisId] ?? 1.0;
    if (weight <= 0) continue;
    const diff = agg.mean - target;
    num += weight * diff * diff;
    den += weight * 100 * 100;
    perAxisGaps.push({
      axisId,
      target: Math.round(target),
      actual: Math.round(agg.mean),
      weight,
      diff: Math.round(diff),
    });
  }

  const score = den === 0 ? 50 : Math.round(100 * (1 - Math.sqrt(num / den)) * 10) / 10;
  return { score, numerator: num, denominator: den, perAxisGaps };
}

/**
 * Aggregate survey answers into a unified 10-axis UserWorkstyleProfile.
 */
export function buildWorkstyleFromAnswers(
  questions: WorkstyleQuestion[],
  answers: Record<string, number>,
  axes: AxisConfig[]
): UserWorkstyleProfile {
  const targetWeightedSum: Record<string, number> = {};
  const weightAccum: Record<string, number> = {};
  const maxWeight: Record<string, number> = {};

  for (const q of questions) {
    const optIdx = answers[q.id];
    if (optIdx === undefined || !q.options[optIdx]) continue;
    const opt = q.options[optIdx];
    for (const [aid, val] of Object.entries(opt.targets)) {
      const w = opt.weights[aid] ?? 1.0;
      targetWeightedSum[aid] = (targetWeightedSum[aid] ?? 0) + val * w;
      weightAccum[aid] = (weightAccum[aid] ?? 0) + w;
      maxWeight[aid] = Math.max(maxWeight[aid] ?? 0, w);
    }
  }

  // Measures no answer touches stay unset: no target, no weight, so the formula skips them (as stats.py does).
  const targets: Record<string, number> = {};
  const weights: Record<string, number> = {};
  for (const axis of axes) {
    if (weightAccum[axis.id] && weightAccum[axis.id] > 0) {
      targets[axis.id] = Math.round(targetWeightedSum[axis.id] / weightAccum[axis.id]);
      weights[axis.id] = Math.round(maxWeight[axis.id] * 10) / 10;
    }
  }

  return { targets, weights, label: 'Your answers' };
}

/**
 * Greedy nearest-neighbor seriation so models with similar personality vectors sit adjacent.
 */
export function clusterOrderModels(models: ModelProfile[], axisIds: string[]): ModelProfile[] {
  if (models.length <= 2) return [...models];
  const vec = (m: ModelProfile) => axisIds.map((id) => m.axes[id]?.mean ?? 50);
  const dist = (a: number[], b: number[]) =>
    Math.sqrt(a.reduce((acc, v, i) => acc + (v - b[i]) ** 2, 0));

  const remaining = [...models].sort((a, b) => {
    const avgA = axisIds.reduce((s, id) => s + (a.axes[id]?.mean ?? 50), 0);
    const avgB = axisIds.reduce((s, id) => s + (b.axes[id]?.mean ?? 50), 0);
    return avgB - avgA;
  });

  const ordered: ModelProfile[] = [remaining.shift()!];
  while (remaining.length > 0) {
    const lastVec = vec(ordered[ordered.length - 1]);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = dist(lastVec, vec(remaining[i]));
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}
