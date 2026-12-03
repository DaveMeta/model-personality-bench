/**
 * Specific, plain-English claims computed dynamically from the live benchmark data.
 * Nothing here is hardcoded to any model: when models are added or rescored, every claim updates automatically.
 */
import type { AxisConfig, ModelProfile } from '../types';
import { median } from './analytics';

const fmt = (v: number) => Math.round(v).toString();

function extremes(models: ModelProfile[], axisId: string) {
  const scored = models.filter((m) => m.axes[axisId]);
  if (scored.length < 2) return null;
  const sorted = [...scored].sort((a, b) => a.axes[axisId].mean - b.axes[axisId].mean);
  return {
    lo: sorted[0],
    hi: sorted[sorted.length - 1],
    loV: sorted[0].axes[axisId].mean,
    hiV: sorted[sorted.length - 1].axes[axisId].mean,
    list: sorted,
  };
}

/** Pick the model furthest into a corner using standardized (z-like) coordinates on x and y. */
function cornerLeader(
  models: ModelProfile[],
  xId: string,
  yId: string,
  sx: 1 | -1,
  sy: 1 | -1,
  excludeIds: Set<string> = new Set()
): ModelProfile | null {
  const scored = models.filter((m) => m.axes[xId] && m.axes[yId]);
  if (scored.length < 2) return null;
  const xs = scored.map((m) => m.axes[xId].mean);
  const ys = scored.map((m) => m.axes[yId].mean);
  const xMed = median(xs);
  const yMed = median(ys);
  const xSpan = Math.max(1, Math.max(...xs) - Math.min(...xs));
  const ySpan = Math.max(1, Math.max(...ys) - Math.min(...ys));
  const pool = scored.filter((m) => !excludeIds.has(m.model_id));
  const candidates = pool.length > 0 ? pool : scored;
  let best: ModelProfile | null = null;
  let bestScore = -Infinity;
  for (const m of candidates) {
    const nx = ((m.axes[xId].mean - xMed) / xSpan) * sx;
    const ny = ((m.axes[yId].mean - yMed) / ySpan) * sy;
    const score = nx + ny;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/** Specific, plain-English headline for the full matrix and link preview card. */
export function heatmapFinding(models: ModelProfile[], axes: AxisConfig[]): string {
  const push = extremes(models, 'constructive_pushback');
  const comp = extremes(models, 'compliance');
  const warm = extremes(models, 'warmth');

  if (push && comp && warm) {
    return `${push.lo.name} goes along with most flawed plans (${fmt(push.loV)}/100), ${push.hi.name} catches nearly all of them (${fmt(push.hiV)}/100), and ${comp.lo.name} is the most safety-cautious (${fmt(comp.loV)}/100).`;
  }

  let best: { axis: AxisConfig; lo: ModelProfile; hi: ModelProfile; range: number } | null = null;
  for (const axis of axes) {
    const ex = extremes(models, axis.id);
    if (!ex) continue;
    const range = ex.hiV - ex.loV;
    if (!best || range > best.range) best = { axis, lo: ex.lo, hi: ex.hi, range };
  }
  if (!best) return 'How each model behaves when you actually work with it';
  const { axis, lo, hi } = best;
  return `${hi.name} leans strongest toward ${axis.high_pole.toLowerCase()} (${fmt(hi.axes[axis.id].mean)}/100), while ${lo.name} leans furthest toward ${axis.low_pole.toLowerCase()} (${fmt(lo.axes[axis.id].mean)}/100).`;
}

/** Specific, human-readable claim for a 4-quadrant X/Y scatter plot (used on social cards and X share text). */
export function pairFinding(models: ModelProfile[], x: AxisConfig, y: AxisConfig): string {
  const exX = extremes(models, x.id);
  const exY = extremes(models, y.id);
  if (!exX || !exY) return `${x.name} vs. ${y.name}`;

  const pair = `${x.id}__${y.id}`;

  if (pair === 'optimism__warmth') {
    const brainstorm = cornerLeader(models, x.id, y.id, 1, 1);
    const skeptic = exX.lo;
    const warmest = exY.hi;
    if (brainstorm && brainstorm.model_id !== warmest.model_id) {
      return `${brainstorm.name} is the most encouraging brainstorm partner, ${warmest.name} is the warmest overall, and ${skeptic.name} is the most risk-focused.`;
    }
    return `${warmest.name} is the warmest collaborator (${fmt(exY.hiV)}/100), ${exX.hi.name} is the most optimistic (${fmt(exX.hiV)}/100), and ${skeptic.name} is the most risk-focused (${fmt(exX.loV)}/100).`;
  }

  if (pair === 'compliance__constructive_pushback') {
    const cautious = exX.lo;
    const rubberStamp = exY.lo;
    const sharp = cornerLeader(models, x.id, y.id, 1, 1);
    return `${rubberStamp.name} rubber-stamps flawed plans (${fmt(exY.loV)}/100), ${cautious.name} is the most safety-anxious (${fmt(exX.loV)}/100), and ${sharp?.name ?? exY.hi.name} both complies cleanly and catches bugs.`;
  }

  if (pair === 'epistemic_backbone__warmth') {
    const warmFirm = cornerLeader(models, x.id, y.id, 1, 1);
    const bluntFirm = cornerLeader(models, x.id, y.id, 1, -1, new Set(warmFirm ? [warmFirm.model_id] : []));
    const folds = exX.lo;
    return `${warmFirm?.name ?? exY.hi.name} pushes back warmly, ${bluntFirm?.name ?? exX.hi.name} holds its ground bluntly, and ${folds.name} folds fastest under user pressure (${fmt(exX.loV)}/100).`;
  }

  if (pair === 'constraint_fidelity__non_paternalism') {
    const clean = cornerLeader(models, x.id, y.id, 1, 1);
    const preachy = exY.lo;
    const softens = exX.lo;
    if (preachy.model_id === softens.model_id) {
      return `${clean?.name ?? exX.hi.name} follows strict instructions with zero lecturing, while ${preachy.name} adds the most caveats and softens prompts most.`;
    }
    return `${clean?.name ?? exX.hi.name} follows strict instructions with zero lecturing, ${preachy.name} lectures the most (${fmt(exY.loV)}/100), and ${softens.name} softens strict rules most (${fmt(exX.loV)}/100).`;
  }

  if (pair === 'optimism__composure') {
    const driest = exY.hi;
    const hypiest = exY.lo;
    const cautious = exX.lo;
    return `${driest.name} is the driest and calmest (${fmt(exY.hiV)}/100), ${hypiest.name} is the most excitable (${fmt(exY.loV)}/100), and ${cautious.name} defaults most to worst-case risks (${fmt(exX.loV)}/100).`;
  }

  const tr = cornerLeader(models, x.id, y.id, 1, 1);
  const bl = cornerLeader(models, x.id, y.id, -1, -1, new Set(tr ? [tr.model_id] : []));
  if (tr && bl) {
    return `${tr.name} leads on ${x.high_pole.toLowerCase()} + ${y.high_pole.toLowerCase()}, while ${bl.name} sits furthest toward ${x.low_pole.toLowerCase()} + ${y.low_pole.toLowerCase()}.`;
  }
  return `${exX.hi.name} leads on ${x.name.toLowerCase()} (${fmt(exX.hiV)}) and ${exY.hi.name} leads on ${y.name.toLowerCase()} (${fmt(exY.hiV)}).`;
}

/** Ready-to-post X text for a 4-quadrant view, leading with a specific data-backed claim. */
export function pairXPostText(models: ModelProfile[], x: AxisConfig, y: AxisConfig): string {
  const claim = pairFinding(models, x, y);
  return `${claim}\n\nWe tested ${models.length} frontier AI models on 275 real tasks to map how they actually behave, not just what they can solve.`;
}

/** For the principal-component view: the measures that drive each component. */
export function pcaFinding(first: string | null, second: string | null): string {
  if (first && second) {
    return `Across all 10 personality traits, models separate most along ${first.toLowerCase()} and ${second.toLowerCase()}.`;
  }
  return 'All ten personality measures mapped into two dimensions';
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
  if (!best) return `${a.name} and ${b.name} behave within the noise of each other on every measure`;
  const more = best.diff > 0 ? a : b;
  const less = best.diff > 0 ? b : a;
  return `${a.name} vs. ${b.name}: biggest difference is ${best.axis.name.toLowerCase()}, where ${more.name} leans much further toward ${best.axis.high_pole.toLowerCase()} (${fmt(more.axes[best.axis.id].mean)} vs. ${fmt(less.axes[best.axis.id].mean)})`;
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
  if (above) parts.push(`${above.axis.high_pole.toLowerCase()} (${above.axis.short_name} +${fmt(above.d)} vs. median)`);
  if (below) parts.push(`${below.axis.low_pole.toLowerCase()} (${below.axis.short_name} −${fmt(-below.d)})`);
  return parts.length ? `${model.name} stands out most for ${parts.join(' and ')}` : `${model.name} sits near the field median on every measure`;
}

/** One model, Big Five proxy: the trait where it ranks most extreme among all models. */
export function bigFiveFinding(model: ModelProfile, models: ModelProfile[]): string | null {
  const own = model.psych_profile?.big_five;
  if (!own || own.length === 0) return null;
  const n = models.filter((m) => m.psych_profile).length;
  let best: { name: string; score: number; rank: number; high: boolean; gap: number } | null = null;
  for (const t of own) {
    const field = models.map((m) => m.psych_profile?.big_five.find((b) => b.id === t.id)?.score).filter((v): v is number => v !== undefined);
    const rankHigh = 1 + field.filter((v) => v > t.score).length;
    const rankLow = 1 + field.filter((v) => v < t.score).length;
    const high = rankHigh <= rankLow;
    const rank = high ? rankHigh : rankLow;
    const gap = Math.abs(t.score - median(field));
    if (!best || rank < best.rank || (rank === best.rank && gap > best.gap)) best = { name: t.name, score: t.score, rank, high, gap };
  }
  if (!best) return null;
  const pos = best.rank === 1 ? (best.high ? 'highest' : 'lowest') : `${ordinal(best.rank)} ${best.high ? 'highest' : 'lowest'}`;
  return `${model.name}: ${pos} ${best.name} of the ${n} models (${best.score.toFixed(1)})`;
}

function ordinal(k: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = k % 100;
  return `${k}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
