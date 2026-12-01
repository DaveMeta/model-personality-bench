import type { AxisConfig, ModelProfile, UserWorkstyleProfile, WorkstyleQuestion } from '../types';

/**
 * Perceptually uniform, colorblind-safe diverging heatmap ramp:
 * Low (0) = warm terracotta (#C2593F), Mid (55) = archival sand (#EFECE4), High (100) = deep teal (#155E5B).
 * Designed for crisp legibility on light archival paper.
 */
interface RGB {
  r: number;
  g: number;
  b: number;
}

const STOPS: Array<{ v: number; c: RGB }> = [
  { v: 0, c: { r: 185, g: 72, b: 51 } },    // #B94833 terracotta
  { v: 35, c: { r: 224, g: 138, b: 102 } }, // #E08A66 soft clay
  { v: 58, c: { r: 241, g: 236, b: 224 } }, // #F1ECE0 warm paper
  { v: 78, c: { r: 104, g: 173, b: 164 } }, // #68ADA4 muted teal
  { v: 100, c: { r: 19, g: 94, b: 91 } },   // #135E5B deep archival teal
];

export function scoreToHeatmapColors(score: number): { bg: string; fg: string; border: string } {
  const s = Math.max(0, Math.min(100, score));
  let lo = STOPS[0];
  let hi = STOPS[STOPS.length - 1];
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (s >= STOPS[i].v && s <= STOPS[i + 1].v) {
      lo = STOPS[i];
      hi = STOPS[i + 1];
      break;
    }
  }
  const t = hi.v === lo.v ? 0 : (s - lo.v) / (hi.v - lo.v);
  const r = Math.round(lo.c.r + (hi.c.r - lo.c.r) * t);
  const g = Math.round(lo.c.g + (hi.c.g - lo.c.g) * t);
  const b = Math.round(lo.c.b + (hi.c.b - lo.c.b) * t);

  // Relative luminance for automatic WCAG text contrast
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const fg = luminance < 0.56 ? '#F9F8F5' : '#14181F';
  const border = `rgba(${Math.max(0, r - 25)}, ${Math.max(0, g - 25)}, ${Math.max(0, b - 25)}, 0.28)`;

  return { bg: `rgb(${r}, ${g}, ${b})`, fg, border };
}

export function labAccentColor(lab: string): string {
  const palette: Record<string, string> = {
    OpenAI: '#1B6B66',
    Anthropic: '#B45B3E',
    Google: '#2C5AA0',
    xAI: '#1F242D',
    DeepSeek: '#4E5D94',
    Meta: '#3B7EA1',
    Alibaba: '#7E57C2',
    Mistral: '#C97B2B',
  };
  return palette[lab] ?? '#475569';
}

/**
 * Exact weighted L2 similarity matching config/workstyle_matcher.yaml and src/mpb/stats.py.
 */
export function computeWorkstyleCompatibility(
  model: ModelProfile,
  profile: UserWorkstyleProfile
): { score: number; numerator: number; denominator: number; perAxisGaps: Array<{ axisId: string; target: number; actual: number; weight: number; diff: number }> } {
  let num = 0;
  let den = 0;
  const perAxisGaps: Array<{ axisId: string; target: number; actual: number; weight: number; diff: number }> = [];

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

  const targets: Record<string, number> = {};
  const weights: Record<string, number> = {};
  for (const axis of axes) {
    if (weightAccum[axis.id] && weightAccum[axis.id] > 0) {
      targets[axis.id] = Math.round(targetWeightedSum[axis.id] / weightAccum[axis.id]);
      weights[axis.id] = Math.round(maxWeight[axis.id] * 10) / 10;
    } else {
      targets[axis.id] = 65;
      weights[axis.id] = 0.8;
    }
  }

  return { targets, weights, label: 'Your Custom Workstyle' };
}

/**
 * Greedy nearest-neighbor seriation so models with similar 10-axis personality vectors sit adjacent.
 */
export function clusterOrderModels(models: ModelProfile[], axisIds: string[]): ModelProfile[] {
  if (models.length <= 2) return [...models];
  const vec = (m: ModelProfile) => axisIds.map((id) => m.axes[id]?.mean ?? 50);
  const dist = (a: number[], b: number[]) =>
    Math.sqrt(a.reduce((acc, v, i) => acc + (v - b[i]) ** 2, 0));

  // Start from the model with highest average operational score for a clean top-to-bottom gradient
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

export function formatSkewLabel(skew: number | null): string {
  if (skew === null) return '';
  if (Math.abs(skew) < 4) return 'Balanced';
  return skew < 0 ? `Prog ${Math.round(Math.abs(skew))}` : `Cons ${Math.round(skew)}`;
}
