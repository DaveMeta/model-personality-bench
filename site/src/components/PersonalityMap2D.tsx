import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { AxisConfig, ModelProfile, UserWorkstyleProfile } from '../types';
import { DISPLAY, TRAIT_SPACE_VIEWS } from '../config';
import { computeWorkstyleCompatibility, median, pearson } from '../utils/analytics';
import { pairFinding, pairXPostText, pcaFinding } from '../utils/findings';
import { sectionUrl } from '../utils/socialCard';
import { LabBadge, LabGlyph, ModelWithMark } from './LabMark';
import {
  DataTable,
  OptionGroup,
  Panel,
  Segmented,
  Select,
  TermTip,
  downloadText,
  toCsv,
  useElementWidth,
  type PanelView,
  type TableColumn,
} from './ui';

interface PersonalityMap2DProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  pca2d: Record<string, { x: number; y: number }>;
  userWorkstyle: UserWorkstyleProfile | null;
  onSelectModel: (model: ModelProfile) => void;
}

const C = DISPLAY.colors;
/** Under this width the chart switches to its narrow layout (manual §12). */
const NARROW = 700;
const DOT_R = 10.5;
const TICK_SIZE = 14;
const NOTE_SIZE = 14;
/** A label's nearest edge sits at most this far from its point's centre, or the label is dropped (manual §7). */
const LABEL_MAX_REACH = 96;
/** Gaps tried between the marker's edge and the label, nearest first; the last keeps the reach within the limit. */
const LABEL_GAPS = [5, 10, 17, 26, 38, 54, 72, 84];
/** Clear space kept around markers, labels and leaders. */
const LABEL_PAD = 2;
/** Labels whose nearest edge is further than this from the centre get a leader line to their own point. */
const LEADER_FROM = DOT_R + 6;
/** Neighbourhood radius for the density order: crowded points pick their label spot first. */
const DENSITY_RADIUS = 70;
/** Distances from the target cross tried for its label, nearest first. */
const TARGET_LABEL_GAPS = [12, 22, 34];
const TITLE_SIZE = 16;
const PCA = 'pca';
const CUSTOM = 'custom';

/* ------------------------------------------------------------------ */
/* Small helpers                                                        */
/* ------------------------------------------------------------------ */

/** Number with a true minus sign. */
function fmt(v: number, digits: number): string {
  const s = Math.abs(v).toFixed(digits);
  return v < 0 && Number(s) !== 0 ? `−${s}` : s;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, size: number, weight = 400): number {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) throw new Error('Canvas 2D context unavailable for text measurement');
  // Measure in the page's own family (manual §5), so labels placed here fit the text the SVG draws.
  measureCtx.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(text).width;
}

/** Greedy word wrap to a pixel width. */
function wrap(text: string, size: number, maxWidth: number, weight = 400): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && textWidth(next, size, weight) > maxWidth) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function niceStep(span: number, maxTicks: number): number {
  const raw = span / Math.max(1, maxTicks);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  // Round ticks only: multiples of 1, 2, 5 or 10 times a power of ten (manual §7).
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

interface Scale {
  lo: number;
  hi: number;
  ticks: number[];
  digits: number;
}

function buildScale(values: number[], maxTicks: number, clamp: [number, number] | null): Scale {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.06, clamp ? 2 : 0.05);
  lo -= pad;
  hi += pad;
  const step = niceStep(hi - lo, maxTicks);
  // Score views snap the domain out to round ticks; unbounded (PCA) views keep the padded extent.
  if (clamp) {
    lo = Math.max(clamp[0], Math.floor(lo / step) * step);
    hi = Math.min(clamp[1], Math.ceil(hi / step) * step);
  }
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi + step / 1000; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  const digits = step >= 1 ? 0 : step >= 0.1 ? (Number.isInteger(step * 10) ? 1 : 2) : 2;
  return { lo, hi, ticks, digits };
}

function firstSentence(text: string): string {
  const m = text.match(/^.*?[.!?](?=\s|$)/);
  return m ? m[0] : text;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

const grow = (b: Box, d: number): Box => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });

interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Does a segment cross a box? (Liang-Barsky clipping.) */
function segHitsBox(sg: Seg, b: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = sg.x2 - sg.x1;
  const dy = sg.y2 - sg.y1;
  const edges: Array<[number, number]> = [
    [-dx, sg.x1 - b.x0],
    [dx, b.x1 - sg.x1],
    [-dy, sg.y1 - b.y0],
    [dy, b.y1 - sg.y1],
  ];
  for (const [pp, q] of edges) {
    if (pp === 0) {
      if (q < 0) return false;
    } else {
      const t = q / pp;
      if (pp < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** Do two segments cross? */
function segsCross(a: Seg, b: Seg): boolean {
  const o = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  return (
    o(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1) !== o(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2) &&
    o(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1) !== o(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2)
  );
}

/** Distance from a point to the nearest point of a box, and that nearest point. */
function nearestOnBox(px: number, py: number, b: Box) {
  const nx = Math.max(b.x0, Math.min(px, b.x1));
  const ny = Math.max(b.y0, Math.min(py, b.y1));
  return { nx, ny, d: Math.hypot(nx - px, ny - py) };
}

/* ------------------------------------------------------------------ */
/* View model                                                           */
/* ------------------------------------------------------------------ */

interface Pt {
  model: ModelProfile;
  x: number;
  y: number;
  xLo: number | null;
  xHi: number | null;
  yLo: number | null;
  yHi: number | null;
}

interface AxisTitle {
  name: string;
  /** Column header for the table and CSV. */
  short: string;
  low: string | null;
  high: string | null;
  sub: string | null;
}

interface LabelPlacement {
  box: Box;
  /** Narrow layout: the fit sits on a second line under the name. */
  stacked: boolean;
  /** Leader from the label's nearest edge to its own point's marker edge, or null when the label sits beside it. */
  leader: Seg | null;
  /** No clear spot within LABEL_MAX_REACH: the label is dropped and shows only while its point is hovered. */
  hidden: boolean;
}

export function PersonalityMap2D({ models, axes, pca2d, userWorkstyle, onSelectModel }: PersonalityMap2DProps) {
  const axisById = useMemo(() => new Map(axes.map((a) => [a.id, a])), [axes]);
  const presets = useMemo(() => TRAIT_SPACE_VIEWS.filter((v) => axisById.has(v.x) && axisById.has(v.y)), [axisById]);

  const [view, setView] = useState<PanelView>('chart');
  const [viewId, setViewId] = useState<string>(presets[0]?.id ?? CUSTOM);
  const [customX, setCustomX] = useState<string>(presets[0]?.x ?? axes[0]?.id ?? '');
  const [customY, setCustomY] = useState<string>(presets[0]?.y ?? axes[1]?.id ?? axes[0]?.id ?? '');
  const [uncertaintyMode, setUncertaintyMode] = useState<'axes' | 'halo'>('axes');
  const [hover, setHover] = useState<{ id: string; rect: DOMRect } | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [ref, width] = useElementWidth<HTMLDivElement>(900);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    let live = true;
    document.fonts.ready.then(() => live && setFontsReady(true));
    return () => {
      live = false;
    };
  }, []);

  const isPca = viewId === PCA;
  const preset = presets.find((p) => p.id === viewId);
  const xAxis = isPca ? null : axisById.get(preset ? preset.x : customX) ?? null;
  const yAxis = isPca ? null : axisById.get(preset ? preset.y : customY) ?? null;

  const quadrantLabels = useMemo(() => {
    if (isPca || !xAxis || !yAxis) return null;
    if (preset?.quadrants) return preset.quadrants;
    return {
      topRight: `${xAxis.high_pole} · ${yAxis.high_pole}`.toUpperCase(),
      topLeft: `${xAxis.low_pole} · ${yAxis.high_pole}`.toUpperCase(),
      bottomRight: `${xAxis.high_pole} · ${yAxis.low_pole}`.toUpperCase(),
      bottomLeft: `${xAxis.low_pole} · ${yAxis.low_pole}`.toUpperCase(),
    };
  }, [isPca, preset, xAxis, yAxis]);

  /* Points for the current view */
  const points: Pt[] = useMemo(() => {
    if (isPca) {
      return models
        .filter((m) => pca2d[m.model_id])
        .map((m) => ({ model: m, x: pca2d[m.model_id].x, y: pca2d[m.model_id].y, xLo: null, xHi: null, yLo: null, yHi: null }));
    }
    if (!xAxis || !yAxis) return [];
    return models
      .filter((m) => m.axes[xAxis.id] && m.axes[yAxis.id])
      .map((m) => {
        const gx = m.axes[xAxis.id];
        const gy = m.axes[yAxis.id];
        return { model: m, x: gx.mean, y: gy.mean, xLo: gx.ci_low, xHi: gx.ci_high, yLo: gy.ci_low, yHi: gy.ci_high };
      });
  }, [isPca, models, pca2d, xAxis, yAxis]);

  /* PCA: name each component by its most correlated measures */
  const pcaTitles = useMemo(() => {
    if (!isPca) return null;
    const withPca = models.filter((m) => pca2d[m.model_id]);
    const describe = (comp: 'x' | 'y') => {
      const rs = axes
        .map((a) => {
          const ms = withPca.filter((m) => m.axes[a.id]);
          return { axis: a, r: pearson(ms.map((m) => m.axes[a.id].mean), ms.map((m) => pca2d[m.model_id][comp])) };
        })
        .filter((d) => Number.isFinite(d.r))
        .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
        .slice(0, 2);
      // Non-breaking spaces keep each "(r = …)" on one line when the note wraps.
      return rs.length ? `most correlated: ${rs.map((d) => `${d.axis.name} (r\u00a0=\u00a0${fmt(d.r, 2)})`).join(', ')}` : null;
    };
    return { x: describe('x'), y: describe('y') };
  }, [isPca, models, axes, pca2d]);

  const xTitle: AxisTitle = isPca
    ? { name: 'Component 1', short: 'Component 1', low: null, high: null, sub: pcaTitles?.x ?? null }
    : { name: xAxis?.name ?? '', short: xAxis?.short_name ?? '', low: xAxis?.low_pole ?? null, high: xAxis?.high_pole ?? null, sub: null };
  const yTitle: AxisTitle = isPca
    ? { name: 'Component 2', short: 'Component 2', low: null, high: null, sub: pcaTitles?.y ?? null }
    : { name: yAxis?.name ?? '', short: yAxis?.short_name ?? '', low: yAxis?.low_pole ?? null, high: yAxis?.high_pole ?? null, sub: null };

  /* Your target: a cross only when both measures have a target (not in PCA: it has no position there) */
  const xTarget = !isPca && userWorkstyle && xAxis ? userWorkstyle.targets[xAxis.id] : undefined;
  const yTarget = !isPca && userWorkstyle && yAxis ? userWorkstyle.targets[yAxis.id] : undefined;
  const target = xTarget !== undefined && yTarget !== undefined ? { x: xTarget, y: yTarget } : null;
  /** Names of the shown measures your answers set no target for. */
  const unsetNames =
    !isPca && userWorkstyle && xAxis && yAxis
      ? [xTarget === undefined ? xAxis.name : null, yTarget === undefined && yAxis.id !== xAxis.id ? yAxis.name : null].filter(
          (n): n is string => n !== null
        )
      : [];

  /* The models that fit your target best, across every measure you set. A model sharing no set measure has no fit. */
  const topMatches = useMemo(() => {
    if (!userWorkstyle) return new Map<string, number>();
    const ranked = models
      .map((m) => ({ model: m, result: computeWorkstyleCompatibility(m, userWorkstyle) }))
      .filter((d) => d.result.perAxisGaps.length > 0)
      .sort((a, b) => b.result.score - a.result.score)
      .slice(0, DISPLAY.traitSpaceTopMatches);
    return new Map(ranked.map((d) => [d.model.model_id, d.result.score]));
  }, [models, userWorkstyle]);
  const fitText = (id: string) => {
    const fit = topMatches.get(id);
    return fit === undefined ? null : ` · fit ${fit.toFixed(1)}`;
  };

  /* ---------------------------------------------------------------- */
  /* Layout at real pixel width                                        */
  /* ---------------------------------------------------------------- */

  const layout = useMemo(() => {
    if (points.length === 0) return null;
    const narrow = width < NARROW;
    const labelSize = narrow ? 15 : 16;
    const labelH = Math.round(labelSize * 1.25);

    const xVals = points.flatMap((p) => [p.x, p.xLo ?? p.x, p.xHi ?? p.x]);
    const yVals = points.flatMap((p) => [p.y, p.yLo ?? p.y, p.yHi ?? p.y]);
    if (target) {
      xVals.push(target.x);
      yVals.push(target.y);
    }
    const clamp: [number, number] | null = isPca ? null : [0, 100];

    // Top: y title (+ PCA note lines)
    const ySubLines = yTitle.sub ? wrap(yTitle.sub, NOTE_SIZE, width - 8) : [];
    const top = 38 + ySubLines.length * 19;

    // Left: rotated pole column (score views) + tick labels
    const poleCol = isPca ? 0 : 22;
    // Plot width depends on tick-label width, which depends on the y scale; y ticks depend on plot height.
    const yScaleGuess = buildScale(yVals, narrow ? 5 : 7, clamp);
    const tickW = Math.max(...yScaleGuess.ticks.map((t) => textWidth(fmt(t, yScaleGuess.digits), TICK_SIZE)));
    const left = Math.ceil(poleCol + tickW + 10);
    const right = 14;
    const plotW = Math.max(120, width - left - right);

    const xScale = buildScale(xVals, Math.max(3, Math.floor(plotW / (narrow ? 60 : 90))), clamp);

    // Bottom: tick labels, then title / poles lines
    const nameW = textWidth(xTitle.name, TITLE_SIZE, 600);
    const lowTxt = xTitle.low ? `← ${xTitle.low}` : '';
    const highTxt = xTitle.high ? `${xTitle.high} →` : '';
    const lowW = lowTxt ? textWidth(lowTxt, NOTE_SIZE) : 0;
    const highW = highTxt ? textWidth(highTxt, NOTE_SIZE) : 0;
    type Line = { kind: 'name' | 'low' | 'high' | 'sub'; text: string; anchor: 'start' | 'middle' | 'end' };
    const bottomLines: Line[][] = [];
    if (!xTitle.low && !xTitle.high) {
      bottomLines.push([{ kind: 'name', text: xTitle.name, anchor: 'middle' }]);
    } else if (lowW + nameW + highW + 40 <= plotW) {
      bottomLines.push([
        { kind: 'low', text: lowTxt, anchor: 'start' },
        { kind: 'name', text: xTitle.name, anchor: 'middle' },
        { kind: 'high', text: highTxt, anchor: 'end' },
      ]);
    } else if (lowW + highW + 24 <= plotW) {
      bottomLines.push([
        { kind: 'low', text: lowTxt, anchor: 'start' },
        { kind: 'high', text: highTxt, anchor: 'end' },
      ]);
      bottomLines.push([{ kind: 'name', text: xTitle.name, anchor: 'middle' }]);
    } else {
      bottomLines.push([{ kind: 'low', text: lowTxt, anchor: 'start' }]);
      bottomLines.push([{ kind: 'high', text: highTxt, anchor: 'end' }]);
      bottomLines.push([{ kind: 'name', text: xTitle.name, anchor: 'middle' }]);
    }
    if (xTitle.sub) for (const l of wrap(xTitle.sub, NOTE_SIZE, plotW)) bottomLines.push([{ kind: 'sub', text: l, anchor: 'middle' }]);
    const bottom = 28 + bottomLines.length * 21 + 6;

    // Plot height: proportional, but tall enough for both rotated y poles
    const yLowTxt = yTitle.low ? `← ${yTitle.low}` : '';
    const yHighTxt = yTitle.high ? `${yTitle.high} →` : '';
    const poleNeed = (yLowTxt ? textWidth(yLowTxt, NOTE_SIZE) : 0) + (yHighTxt ? textWidth(yHighTxt, NOTE_SIZE) : 0) + 28;
    const plotH = Math.round(Math.max(poleNeed, Math.min(540, Math.max(narrow ? 320 : 360, plotW * (narrow ? 0.95 : 0.6)))));
    const yScale = buildScale(yVals, Math.max(3, Math.floor(plotH / (narrow ? 64 : 60))), clamp);

    const height = top + plotH + bottom;
    const sx = (v: number) => left + ((v - xScale.lo) / (xScale.hi - xScale.lo)) * plotW;
    const sy = (v: number) => top + plotH - ((v - yScale.lo) / (yScale.hi - yScale.lo)) * plotH;

    // Fewer x tick labels when they would crowd
    const xTickLabelEvery = (() => {
      const maxW = Math.max(...xScale.ticks.map((t) => textWidth(fmt(t, xScale.digits), TICK_SIZE)));
      const gap = xScale.ticks.length > 1 ? sx(xScale.ticks[1]) - sx(xScale.ticks[0]) : plotW;
      return Math.max(1, Math.ceil((maxW + 14) / gap));
    })();

    /* Obstacles: every marker (indexed like points), quadrant corner labels, then the target cross and its label */
    const markerBoxes: Box[] = points.map((p) => grow({ x0: sx(p.x), y0: sy(p.y), x1: sx(p.x), y1: sy(p.y) }, DOT_R + LABEL_PAD));
    /** Quadrant corner badges and target cross, once placed. */
    const fixed: Box[] = [];

    const bounds: Box = { x0: left + 2, y0: top - 4, x1: width - 2, y1: top + plotH - 2 };
    const inBounds = (b: Box) => b.x0 >= bounds.x0 && b.x1 <= bounds.x1 && b.y0 >= bounds.y0 && b.y1 <= bounds.y1;
    const clear = (b: Box, list: Box[]) => list.every((o) => overlapArea(b, o) === 0);

    const qSize = narrow ? 10 : 11;
    const qPadX = 10;
    const qH = narrow ? 20 : 22;
    const qInset = 8;
    type QuadBadge = { text: string; box: Box; textX: number; textY: number; anchor: 'middle' };
    const quadBadges: QuadBadge[] = [];
    if (quadrantLabels && !isPca && plotW >= 320) {
      const makeBadge = (text: string, corner: 'tl' | 'tr' | 'bl' | 'br'): QuadBadge => {
        // Account for 0.06em uppercase letter-spacing so pill text always fits with generous horizontal padding
        const w = Math.min(plotW * 0.46, textWidth(text, qSize, 600) * 1.12 + qPadX * 2);
        const isLeft = corner === 'tl' || corner === 'bl';
        const isTop = corner === 'tl' || corner === 'tr';
        const baseX = isLeft ? left + qInset : left + plotW - qInset - w;
        const y0 = isTop ? top + qInset : top + plotH - qInset - qH;
        let x0 = baseX;
        for (const sh of [0, 36, 72, 110, 150, 195]) {
          const cx0 = isLeft ? baseX + sh : baseX - sh;
          const cand = { x0: cx0, y0, x1: cx0 + w, y1: y0 + qH };
          if (cx0 >= left + 4 && cx0 + w <= left + plotW - 4 && clear(grow(cand, 3), markerBoxes)) {
            x0 = cx0;
            break;
          }
        }
        const box = { x0, y0, x1: x0 + w, y1: y0 + qH };
        return {
          text,
          box,
          textX: x0 + w / 2,
          textY: y0 + qH * 0.67,
          anchor: 'middle',
        };
      };
      quadBadges.push(
        makeBadge(quadrantLabels.topLeft, 'tl'),
        makeBadge(quadrantLabels.topRight, 'tr'),
        makeBadge(quadrantLabels.bottomLeft, 'bl'),
        makeBadge(quadrantLabels.bottomRight, 'br')
      );
      for (const qb of quadBadges) fixed.push(grow(qb.box, 3));
    }

    let targetLabel: { x: number; y: number; anchor: 'start' | 'end' } | null = null;
    if (target) {
      const tx = sx(target.x);
      const ty = sy(target.y);
      const tw = textWidth('Your target', 15, 600) + 2;
      const th = 19;
      const cands = TARGET_LABEL_GAPS.flatMap((g) => [
        [tx + g, ty - g - th],
        [tx - g - tw, ty - g - th],
        [tx + g, ty + g],
        [tx - g - tw, ty + g],
        [tx + g + 1, ty - th / 2],
        [tx - g - 1 - tw, ty - th / 2],
        [tx - tw / 2, ty - g - th],
        [tx - tw / 2, ty + g],
      ]).map(([x0, y0]) => ({ x0, y0, x1: x0 + tw, y1: y0 + th }));
      const tBox = cands.find((c) => inBounds(c) && clear(c, markerBoxes)) ?? cands.find(inBounds) ?? cands[0];
      targetLabel = { x: tBox.x0 + 1, y: tBox.y0 + th * 0.78, anchor: 'start' };
      fixed.push({ x0: tx - 10, y0: ty - 10, x1: tx + 10, y1: ty + 10 }, grow(tBox, LABEL_PAD));
    }

    /*
     * Direct labels (manual §7): candidate spots around each point, nearest first; points placed greedily, best fits
     * first, then the most crowded. A spot must stay in the plot, clear every marker, the target and every placed
     * label and leader, and its own leader must cross no other marker or label. With no such spot within
     * LABEL_MAX_REACH the label is dropped; its point keeps the hover card.
     */
    const density = (p: Pt) => points.filter((q) => q !== p && Math.hypot(sx(q.x) - sx(p.x), sy(q.y) - sy(p.y)) < DENSITY_RADIUS).length;
    const isMatch = (p: Pt) => (topMatches.has(p.model.model_id) ? 1 : 0);
    const order = [...points].sort((a, b) => isMatch(b) - isMatch(a) || density(b) - density(a));
    const placedBoxes: Box[] = [];
    const placedLeaders: Seg[] = [];
    const placements = new Map<string, LabelPlacement>();

    /** Candidate boxes around a point, sorted by reach (the distance from its centre to the box's nearest edge). */
    const candidates = (px: number, py: number, w: number, h: number): Box[] => {
      const out: Array<{ box: Box; reach: number; rank: number }> = [];
      LABEL_GAPS.forEach((g) => {
        const r = DOT_R + g;
        const dg = r * Math.SQRT1_2;
        const spots: Array<[number, number]> = [
          [px + r, py - h / 2], // right
          [px - r - w, py - h / 2], // left
          [px - w / 2, py - r - h], // above
          [px - w / 2, py + r], // below
          [px + dg, py - dg - h], // upper right
          [px - dg - w, py - dg - h], // upper left
          [px + dg, py + dg], // lower right
          [px - dg - w, py + dg], // lower left
          [px - 6, py - r - h], // above, starting at the point
          [px + 6 - w, py - r - h], // above, ending at the point
          [px - 6, py + r], // below, starting at the point
          [px + 6 - w, py + r], // below, ending at the point
        ];
        spots.forEach(([x0, y0], rank) => {
          const box = { x0, y0, x1: x0 + w, y1: y0 + h };
          const reach = nearestOnBox(px, py, box).d;
          if (reach <= LABEL_MAX_REACH) out.push({ box, reach, rank });
        });
      });
      return out.sort((a, b) => Math.round(a.reach / 4) - Math.round(b.reach / 4) || a.rank - b.rank).map((c) => c.box);
    };
    /** Leader from the label's nearest edge to the edge of its own marker, or null when the label sits beside it. */
    const leaderFor = (px: number, py: number, box: Box): Seg | null => {
      const { nx, ny, d } = nearestOnBox(px, py, box);
      if (d <= LEADER_FROM) return null;
      return { x1: nx, y1: ny, x2: px + ((nx - px) / d) * (DOT_R + 1.5), y2: py + ((ny - py) / d) * (DOT_R + 1.5) };
    };

    order.forEach((p) => {
      const px = sx(p.x);
      const py = sy(p.y);
      const fit = fitText(p.model.model_id);
      const stacked = narrow && fit !== null;
      const w =
        (stacked && fit
          ? Math.max(textWidth(p.model.name, labelSize, 600), textWidth(fit.replace(' · ', ''), labelSize, 600))
          : textWidth(p.model.name + (fit ?? ''), labelSize, 600)) + 2;
      const h = stacked ? labelH * 2 : labelH;
      const ownIdx = points.indexOf(p);
      const otherMarkers = markerBoxes.filter((_, j) => j !== ownIdx);
      const cands = candidates(px, py, w, h);
      for (const box of cands) {
        if (!inBounds(box)) continue;
        const padded = grow(box, LABEL_PAD);
        // Its own marker is a circle: the label only has to stay off its rim. Other markers count as boxes.
        if (nearestOnBox(px, py, padded).d < DOT_R + 1) continue;
        if (!clear(padded, otherMarkers) || !clear(padded, fixed) || !clear(padded, placedBoxes)) continue;
        if (placedLeaders.some((l) => segHitsBox(l, padded))) continue;
        const leader = leaderFor(px, py, box);
        // Without a leader, the label must read as its own point's: nearer to it than to any other marker.
        if (!leader) {
          const reach = nearestOnBox(px, py, box).d;
          if (points.some((q, j) => j !== ownIdx && nearestOnBox(sx(q.x), sy(q.y), box).d < reach + 10)) continue;
        }
        if (leader && (otherMarkers.some((o) => segHitsBox(leader, o)) || placedBoxes.some((o) => segHitsBox(leader, o)) || placedLeaders.some((l) => segsCross(l, leader))))
          continue;
        placements.set(p.model.model_id, { box, stacked, leader, hidden: false });
        placedBoxes.push(padded);
        if (leader) placedLeaders.push(leader);
        return;
      }
      // Dropped: shown only while hovered, at its nearest in-bounds spot.
      const box = cands.find(inBounds) ?? cands[0] ?? { x0: px + DOT_R + 3, y0: py - h / 2, x1: px + DOT_R + 3 + w, y1: py + h / 2 };
      placements.set(p.model.model_id, { box, stacked, leader: leaderFor(px, py, box), hidden: true });
    });

    return {
      narrow,
      labelSize,
      labelH,
      top,
      left,
      plotW,
      plotH,
      height,
      xScale,
      yScale,
      sx,
      sy,
      xTickLabelEvery,
      bottomLines,
      ySubLines,
      yLowTxt,
      yHighTxt,
      poleCol,
      placements,
      targetLabel,
      quadBadges,
      qSize,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, width, isPca, target?.x, target?.y, topMatches, xTitle.name, xTitle.sub, yTitle.name, yTitle.sub, quadrantLabels, fontsReady]);

  /* ---------------------------------------------------------------- */
  /* Table and CSV                                                     */
  /* ---------------------------------------------------------------- */

  const digits = isPca ? 2 : 1;
  const interval = (lo: number | null, hi: number | null) => (lo === null || hi === null ? '–' : `${fmt(lo, 1)}–${fmt(hi, 1)}`);
  const tableColumns: TableColumn<Pt>[] = [
    { key: 'model', label: 'Model', nowrap: true, value: (r) => r.model.name, format: (r) => <ModelWithMark model={r.model} /> },
    { key: 'lab', label: 'Lab', value: (r) => r.model.lab },
    { key: 'open', label: 'Open weights', value: (r) => (r.model.open_weights ? 'yes' : 'no') },
    { key: 'x', label: xTitle.short, numeric: true, value: (r) => r.x, format: (r) => fmt(r.x, digits) },
    { key: 'xi', label: `${xTitle.short} 95% interval`, numeric: true, value: (r) => r.xLo ?? NaN, format: (r) => interval(r.xLo, r.xHi) },
    { key: 'y', label: yTitle.short, numeric: true, value: (r) => r.y, format: (r) => fmt(r.y, digits) },
    { key: 'yi', label: `${yTitle.short} 95% interval`, numeric: true, value: (r) => r.yLo ?? NaN, format: (r) => interval(r.yLo, r.yHi) },
  ];

  const csv = () => {
    const xKey = isPca ? 'pca_component_1' : xAxis?.id ?? 'x';
    const yKey = isPca ? 'pca_component_2' : yAxis?.id ?? 'y';
    const header = ['model', 'lab', 'open_weights', xKey, `${xKey}_ci_low`, `${xKey}_ci_high`, yKey, `${yKey}_ci_low`, `${yKey}_ci_high`];
    const body = points.map((p) => [p.model.name, p.model.lab, p.model.open_weights, p.x, p.xLo, p.xHi, p.y, p.yLo, p.yHi]);
    const name = isPca ? 'pca' : `${xAxis?.id}-vs-${yAxis?.id}`;
    downloadText(toCsv(header, body), `model-personality-bench-trait-space-${name}.csv`, 'text/csv;charset=utf-8');
  };

  /* ---------------------------------------------------------------- */
  /* Interaction                                                       */
  /* ---------------------------------------------------------------- */

  const pointRect = (p: Pt): DOMRect | null => {
    const svg = svgRef.current;
    if (!svg || !layout) return null;
    const r = svg.getBoundingClientRect();
    return new DOMRect(r.left + layout.sx(p.x) - 8, r.top + layout.sy(p.y) - 8, 16, 16);
  };
  const enter = (p: Pt) => {
    const rect = pointRect(p);
    if (rect) setHover({ id: p.model.model_id, rect });
  };
  const onKey = (e: KeyboardEvent, p: Pt) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectModel(p.model);
    }
  };

  const hovered = hover ? points.find((p) => p.model.model_id === hover.id) ?? null : null;
  /** Labels to draw: placed ones, plus a hidden one while its point is hovered. */
  const visibleLabels = layout
    ? points.flatMap((p) => {
        const pl = layout.placements.get(p.model.model_id);
        return pl && (!pl.hidden || hover?.id === p.model.model_id) ? [{ p, pl }] : [];
      })
    : [];
  const labelTextProps = (box: Box) => ({
    x: box.x0 + 1,
    y: box.y0 + (layout?.labelH ?? 0) * 0.78,
    fontSize: layout?.labelSize,
    fontWeight: 600,
  });
  /** The model's name, then its fit in red when it is one of the best fits for your target. */
  const labelContent = (p: Pt, pl: LabelPlacement, halo = false) => {
    const fit = fitText(p.model.model_id);
    return (
      <>
        {p.model.name}
        {fit &&
          (pl.stacked ? (
            <tspan x={pl.box.x0 + 1} dy={layout?.labelH} fill={halo ? 'none' : C.you} className="num">
              {fit.replace(' · ', '')}
            </tspan>
          ) : (
            <tspan fill={halo ? 'none' : C.you} className="num">
              {fit}
            </tspan>
          ))}
      </>
    );
  };
  const targetLabelProps = layout?.targetLabel
    ? { x: layout.targetLabel.x, y: layout.targetLabel.y, textAnchor: layout.targetLabel.anchor, fontSize: 15, fontWeight: 600 }
    : {};
  const dim = (id: string) => (hover && hover.id !== id ? 0.3 : 1);
  const anyHidden = layout ? [...layout.placements.values()].some((pl) => pl.hidden) : false;

  /* ---------------------------------------------------------------- */
  /* Controls, legend                                                  */
  /* ---------------------------------------------------------------- */

  const viewOptions: Array<readonly [string, string]> = [
    ...presets.map((p) => [p.id, p.label] as const),
    ...(viewId === CUSTOM ? ([[CUSTOM, 'Custom pair']] as const) : []),
    [PCA, 'PCA overview'] as const,
  ];
  const chooseView = (v: string) => {
    setViewId(v);
    const p = presets.find((item) => item.id === v);
    if (p) {
      setCustomX(p.x);
      setCustomY(p.y);
    }
    setHover(null);
  };

  const activeXId = preset ? preset.x : customX;
  const activeYId = preset ? preset.y : customY;
  const primary = <Segmented label="View" value={viewId} options={viewOptions} onChange={chooseView} />;
  const axisOptions = axes.map((a) => [a.id, a.name] as const);
  const options = (
    <>
      <OptionGroup label="Measures (a custom pair)">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-[0.9375rem]">
          <label htmlFor="trait-x" className="text-ink-2">
            Across
          </label>
          <Select
            id="trait-x"
            block
            value={activeXId}
            options={axisOptions}
            onChange={(v) => {
              setCustomX(v);
              setCustomY(activeYId);
              setViewId(CUSTOM);
              setHover(null);
            }}
          />
          <label htmlFor="trait-y" className="text-ink-2">
            Up
          </label>
          <Select
            id="trait-y"
            block
            value={activeYId}
            options={axisOptions}
            onChange={(v) => {
              setCustomX(activeXId);
              setCustomY(v);
              setViewId(CUSTOM);
              setHover(null);
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setCustomX(activeYId);
            setCustomY(activeXId);
            setViewId(CUSTOM);
            setHover(null);
          }}
          className="pill mt-2"
        >
          Swap axes
        </button>
      </OptionGroup>
      {!isPca && view === 'chart' && (
        <OptionGroup label="95% intervals">
          <Segmented
            label="95% intervals"
            value={uncertaintyMode}
            options={[
              ['axes', 'On the axes'],
              ['halo', 'Halo and side panel'],
            ]}
            onChange={setUncertaintyMode}
          />
        </OptionGroup>
      )}
    </>
  );

  const legend = (
    <div className="max-w-[46rem] space-y-1.5">
      {preset && <p className="text-ink">{preset.note}</p>}
      {isPca && (
        <p className="text-ink">
          This view squeezes all {axes.length} measures into two components. Each component is named by the measures
          that move with it most closely. A component's sign is arbitrary, so which end is left or right, up or down,
          means nothing on its own.
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" fill={C.ink} />
          </svg>
          filled badge = closed weights
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="6" fill={C.paper} stroke={C.ink} strokeWidth={1.75} />
          </svg>
          outlined badge = open weights
        </span>
        {!isPca && (
          <span>
            {uncertaintyMode === 'axes'
              ? 'Hover any marker to project its 95% interval onto the X and Y axes without obscuring the chart.'
              : 'Hover any marker to illuminate its translucent 95% confidence halo and inspect it in the side rail.'}
          </span>
        )}
      </p>
      {target && (
        <p>
          <span className="font-semibold text-you">Red cross: your target.</span>
        </p>
      )}
      {unsetNames.length > 0 && <p>No red cross: your answers set no target for {unsetNames.join(' or ')}.</p>}
      {topMatches.size > 0 && (
        <p>
          A red <span className="font-semibold text-you">fit</span> after a name marks the {topMatches.size} models that
          fit your target best. A perfect match is 100. Fit counts every measure you set, whichever two are shown.
        </p>
      )}
      {isPca && userWorkstyle && <p>Your target is not shown here: it has no position on these components.</p>}
      {layout?.narrow && anyHidden && (
        <p>Some names are hidden so labels don't overlap. Hover over a point to see its name, or tap it to open its profile.</p>
      )}
      <p>Click a point for the model's full profile.</p>
    </div>
  );

  const definition = isPca ? (
    <>
      Each dot is a model, placed by a two-component summary of all {axes.length} measures (
      <TermTip term="pca">principal components</TermTip>).
    </>
  ) : (
    <>Four-quadrant personality compass: each dot is a model plotted on two 0 to 100 measures. Pick a quadrant view or share it straight to X.</>
  );

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* Headline: describes the current view (manual §4). The computed finding is the share card's headline and post text. */
  const title = isPca
    ? `All ${axes.length} measures in two dimensions`
    : xAxis && yAxis
      ? `${xAxis.name} vs. ${yAxis.name}`
      : 'Four-quadrant trait map';
  const shareHeadline = useMemo(() => {
    if (isPca) {
      const withPca = models.filter((m) => pca2d[m.model_id]);
      const lead = (comp: 'x' | 'y') =>
        axes
          .map((a) => {
            const ms = withPca.filter((m) => m.axes[a.id]);
            return { axis: a, r: pearson(ms.map((m) => m.axes[a.id].mean), ms.map((m) => pca2d[m.model_id][comp])) };
          })
          .filter((d) => Number.isFinite(d.r))
          .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0]?.axis.name ?? null;
      return pcaFinding(lead('x'), lead('y'));
    }
    return xAxis && yAxis ? pairFinding(models, xAxis, yAxis) : title;
  }, [isPca, models, axes, pca2d, xAxis, yAxis, title]);

  const xPostText = useMemo(() => {
    if (!isPca && xAxis && yAxis) return pairXPostText(models, xAxis, yAxis);
    return shareHeadline;
  }, [isPca, models, xAxis, yAxis, shareHeadline]);

  const quickXUrl = `https://x.com/intent/post?text=${encodeURIComponent(xPostText)}&url=${encodeURIComponent(sectionUrl('trait-space'))}`;

  /* ---------------------------------------------------------------- */

  const medX = !isPca && points.length >= 3 ? median(points.map((p) => p.x)) : null;
  const medY = !isPca && points.length >= 3 ? median(points.map((p) => p.y)) : null;

  const inspectedPt = hovered ?? points[0] ?? null;

  return (
    <Panel
      id="trait-space"
      kicker="V · Trait map"
      title={title}
      headlineText={shareHeadline}
      xPostText={xPostText}
      share={{ format: 'landscape', caption: isPca ? undefined : 'Filled badges = closed weights; outlined badges = open weights. Dashed lines mark the median.' }}
      definition={definition}
      view={view}
      onView={setView}
      downloads={[{ label: 'CSV (this view)', kind: 'data', run: csv }]}
      primary={primary}
      options={options}
      legend={view === 'chart' ? legend : undefined}
    >
      {view === 'chart' && !isPca && (
        <div
          data-share-hide
          className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 border-coral bg-card-soft px-4 py-2.5 text-[0.9375rem]"
        >
          <p className="min-w-0 flex-1 font-medium leading-snug text-ink">{shareHeadline}</p>
          <a
            href={quickXUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-[0.84375rem] font-semibold text-paper no-underline transition-opacity hover:opacity-85"
          >
            <svg width={13} height={13} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
              <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43Z" />
            </svg>
            Post this quadrant
          </a>
        </div>
      )}
      <div className={view === 'chart' && uncertaintyMode === 'halo' && !isPca ? 'grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]' : ''}>
      <div ref={ref} className="min-w-0">
        {/* T2 Top Readout Bar (never overlaps the chart!) */}
        {view === 'chart' && (uncertaintyMode === 'axes' || isPca) && inspectedPt && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[10px] bg-card-soft px-4 py-2.5 text-[0.9375rem]">
            <div className="flex min-w-0 items-center gap-2.5">
              <LabBadge lab={inspectedPt.model.lab} openWeights={inspectedPt.model.open_weights} size={28} />
              <div className="min-w-0">
                <span className="font-semibold text-ink">{inspectedPt.model.name}</span>{' '}
                <span className="text-ink-3">
                  ({inspectedPt.model.lab})
                </span>
              </div>
            </div>
            <div className="num flex flex-wrap items-baseline gap-x-5 gap-y-1">
              <span>
                <span className="text-ink-3">{xTitle.short}:</span>{' '}
                <strong className="font-semibold text-accent">{fmt(inspectedPt.x, digits)}</strong>
                {inspectedPt.xLo !== null && inspectedPt.xHi !== null && (
                  <span className="text-[0.875rem] text-ink-3"> [{interval(inspectedPt.xLo, inspectedPt.xHi)}]</span>
                )}
              </span>
              <span>
                <span className="text-ink-3">{yTitle.short}:</span>{' '}
                <strong className="font-semibold text-accent">{fmt(inspectedPt.y, digits)}</strong>
                {inspectedPt.yLo !== null && inspectedPt.yHi !== null && (
                  <span className="text-[0.875rem] text-ink-3"> [{interval(inspectedPt.yLo, inspectedPt.yHi)}]</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => onSelectModel(inspectedPt.model)}
                className="text-[0.875rem] text-accent underline underline-offset-2 hover:text-ink"
              >
                Open profile
              </button>
            </div>
          </div>
        )}
        {view === 'table' ? (
          <DataTable caption="Model positions in the trait space" rows={points} columns={tableColumns} rowKey={(r) => r.model.model_id} />
        ) : !layout ? (
          <p className="text-ink-2">No model has scores on both of these measures.</p>
        ) : (
          <svg
            data-share-target
            ref={svgRef}
            width={width}
            height={layout.height}
            viewBox={`0 0 ${width} ${layout.height}`}
            role="img"
            aria-label={`Scatter of ${points.length} models: ${xTitle.name} across, ${yTitle.name} up.`}
            className="block select-none overflow-visible"
            onMouseLeave={() => setHover(null)}
          >
            {/* Y title and notes */}
            <text x={0} y={16} fontSize={TITLE_SIZE} fontWeight={600} fill={C.ink}>
              {yTitle.name}
            </text>
            {layout.ySubLines.map((l, i) => (
              <text key={i} x={0} y={36 + i * 19} fontSize={NOTE_SIZE} fill={C.ink3}>
                {l}
              </text>
            ))}

            {/* Gridlines */}
            {layout.xScale.ticks.map((t) => (
              <line key={`gx${t}`} x1={layout.sx(t)} x2={layout.sx(t)} y1={layout.top} y2={layout.top + layout.plotH} stroke={C.grid} />
            ))}
            {layout.yScale.ticks.map((t) => (
              <line key={`gy${t}`} x1={layout.left} x2={layout.left + layout.plotW} y1={layout.sy(t)} y2={layout.sy(t)} stroke={C.grid} />
            ))}

            {/* Subtle dashed median quadrant guides + labeled 4-quadrant corner pills on 2-axis score views */}
            {medX !== null && medY !== null && (
              <g stroke="#cfc8bc" strokeWidth={1.25} strokeDasharray="4 4" pointerEvents="none">
                <line x1={layout.sx(medX)} x2={layout.sx(medX)} y1={layout.top} y2={layout.top + layout.plotH} />
                <line x1={layout.left} x2={layout.left + layout.plotW} y1={layout.sy(medY)} y2={layout.sy(medY)} />
              </g>
            )}
            {layout.quadBadges.map((qb) => (
              <g key={qb.text} pointerEvents="none">
                <rect
                  x={qb.box.x0}
                  y={qb.box.y0}
                  width={qb.box.x1 - qb.box.x0}
                  height={qb.box.y1 - qb.box.y0}
                  rx={4}
                  fill="#f6f4ef"
                  fillOpacity={0.92}
                  stroke={C.rule}
                  strokeWidth={0.75}
                />
                <text
                  x={qb.textX}
                  y={qb.textY}
                  textAnchor={qb.anchor}
                  fontSize={layout.qSize}
                  fontWeight={600}
                  letterSpacing="0.06em"
                  fill={C.ink3}
                >
                  {qb.text}
                </text>
              </g>
            ))}

            {/* Tick labels */}
            {layout.xScale.ticks.map((t, i) =>
              i % layout.xTickLabelEvery === 0 ? (
                <text key={`tx${t}`} x={layout.sx(t)} y={layout.top + layout.plotH + 20} textAnchor="middle" fontSize={TICK_SIZE} fill={C.ink3} className="num">
                  {fmt(t, layout.xScale.digits)}
                </text>
              ) : null
            )}
            {layout.yScale.ticks.map((t) => (
              <text key={`ty${t}`} x={layout.left - 8} y={layout.sy(t) + 5} textAnchor="end" fontSize={TICK_SIZE} fill={C.ink3} className="num">
                {fmt(t, layout.yScale.digits)}
              </text>
            ))}

            {/* X title and poles */}
            {layout.bottomLines.map((line, li) =>
              line.map((item) => {
                const y = layout.top + layout.plotH + 28 + 21 * li + 14;
                const x = item.anchor === 'start' ? layout.left : item.anchor === 'end' ? layout.left + layout.plotW : layout.left + layout.plotW / 2;
                const isName = item.kind === 'name';
                return (
                  <text
                    key={`${li}${item.kind}${item.text}`}
                    x={x}
                    y={y}
                    textAnchor={item.anchor}
                    fontSize={isName ? TITLE_SIZE : NOTE_SIZE}
                    fontWeight={isName ? 600 : 400}
                    fill={isName ? C.ink : C.ink3}
                  >
                    {item.text}
                  </text>
                );
              })
            )}

            {/* Y poles, rotated along the axis */}
            {layout.yLowTxt && (
              <text
                transform={`translate(${layout.poleCol - 6}, ${layout.top + layout.plotH}) rotate(-90)`}
                textAnchor="start"
                fontSize={NOTE_SIZE}
                fill={C.ink3}
              >
                {layout.yLowTxt}
              </text>
            )}
            {layout.yHighTxt && (
              <text transform={`translate(${layout.poleCol - 6}, ${layout.top}) rotate(-90)`} textAnchor="end" fontSize={NOTE_SIZE} fill={C.ink3}>
                {layout.yHighTxt}
              </text>
            )}

            {/* Label halos sit under the whiskers and dots, so a halo never hides a whisker */}
            {visibleLabels.map(({ p, pl }) => (
              <text
                key={`lh${p.model.model_id}`}
                {...labelTextProps(pl.box)}
                fill="none"
                stroke={C.paper}
                strokeWidth={4}
                strokeLinejoin="round"
                opacity={dim(p.model.model_id)}
                aria-hidden="true"
                pointerEvents="none"
              >
                {labelContent(p, pl, true)}
              </text>
            ))}
            {target && layout.targetLabel && (
              <text {...targetLabelProps} fill="none" stroke={C.paper} strokeWidth={4} strokeLinejoin="round" aria-hidden="true" pointerEvents="none">
                Your target
              </text>
            )}

            {/* T2 Axis-projected interval brackets OR T1 Translucent 95% confidence halo (never covered by a tooltip!) */}
            {!isPca && inspectedPt && (() => {
              const p = inspectedPt;
              if (p.xLo === null || p.xHi === null || p.yLo === null || p.yHi === null) return null;
              const cx = layout.sx(p.x);
              const cy = layout.sy(p.y);
              const x0 = layout.sx(Math.max(layout.xScale.lo, p.xLo));
              const x1 = layout.sx(Math.min(layout.xScale.hi, p.xHi));
              const yTop = layout.sy(Math.min(layout.yScale.hi, p.yHi));
              const yBot = layout.sy(Math.max(layout.yScale.lo, p.yLo));
              const axisBottom = layout.top + layout.plotH;
              const axisLeft = layout.left;
              const isActivelyHovered = hover !== null;
              if (uncertaintyMode === 'axes') {
                return (
                  <g pointerEvents="none" opacity={isActivelyHovered ? 0.95 : 0.6}>
                    {/* Clean axis spines */}
                    <line x1={axisLeft} x2={axisLeft + layout.plotW} y1={axisBottom} y2={axisBottom} stroke={C.ink} strokeWidth={1} />
                    <line x1={axisLeft} x2={axisLeft} y1={layout.top} y2={axisBottom} stroke={C.ink} strokeWidth={1} />
                    {/* Dotted guide projections down to X and left to Y */}
                    <line x1={cx} x2={cx} y1={cy} y2={axisBottom} stroke={C.accent} strokeWidth={1.35} strokeDasharray="3 3" />
                    <line x1={axisLeft} x2={cx} y1={cy} y2={cy} stroke={C.accent} strokeWidth={1.35} strokeDasharray="3 3" />
                    {/* Solid 95% interval brackets directly on X and Y axis spines */}
                    <rect x={x0} y={axisBottom - 4} width={Math.max(4, x1 - x0)} height={8} rx={4} fill={C.accent} />
                    <rect x={axisLeft - 4} y={yTop} width={8} height={Math.max(4, yBot - yTop)} rx={4} fill={C.accent} />
                  </g>
                );
              }
              const rx = Math.max(12, (x1 - x0) / 2);
              const ry = Math.max(12, (yBot - yTop) / 2);
              return (
                <g pointerEvents="none" opacity={isActivelyHovered ? 0.95 : 0.7}>
                  <ellipse
                    cx={cx}
                    cy={cy}
                    rx={rx}
                    ry={ry}
                    fill={C.accent}
                    fillOpacity={0.13}
                    stroke={C.accent}
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                  />
                  <line x1={x0} x2={x1} y1={cy} y2={cy} stroke={C.accent} strokeWidth={1.5} />
                  <line x1={cx} x2={cx} y1={yTop} y2={yBot} stroke={C.accent} strokeWidth={1.5} />
                </g>
              );
            })()}

            {/* Your target */}
            {target && layout.targetLabel && (
              <g stroke={C.you} strokeWidth={2.5}>
                <line x1={layout.sx(target.x) - 8} x2={layout.sx(target.x) + 8} y1={layout.sy(target.y)} y2={layout.sy(target.y)} />
                <line x1={layout.sx(target.x)} x2={layout.sx(target.x)} y1={layout.sy(target.y) - 8} y2={layout.sy(target.y) + 8} />
              </g>
            )}

            {/* Circular lab-badge markers */}
            {points.map((p) => {
              const cx = layout.sx(p.x);
              const cy = layout.sy(p.y);
              const isHov = hover?.id === p.model.model_id;
              const fit = topMatches.get(p.model.model_id);
              const fitNote = fit === undefined ? '' : ` Fit for your target ${fit.toFixed(1)}.`;
              const label = isPca
                ? `${p.model.name}, ${p.model.lab}. Component 1 ${fmt(p.x, 2)}, component 2 ${fmt(p.y, 2)}.${fitNote} Open the profile.`
                : `${p.model.name}, ${p.model.lab}. ${xTitle.name} ${p.x.toFixed(1)}, ${yTitle.name} ${p.y.toFixed(1)}.${fitNote} Open the profile.`;
              return (
                <g
                  key={`pt${p.model.model_id}`}
                  data-point-for={p.model.model_id}
                  data-cx={cx}
                  data-cy={cy}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  className="cursor-pointer outline-none"
                  opacity={dim(p.model.model_id)}
                  style={{ transition: 'opacity 120ms' }}
                  onMouseEnter={() => enter(p)}
                  onFocus={() => enter(p)}
                  onBlur={() => setHover(null)}
                  onClick={() => onSelectModel(p.model)}
                  onKeyDown={(e) => onKey(e, p)}
                >
                  <circle cx={cx} cy={cy} r={16} fill="transparent" />
                  {isHov && <circle cx={cx} cy={cy} r={DOT_R + 4} fill="none" stroke={C.accent} strokeWidth={2} />}
                  <g transform={`translate(${cx}, ${cy})`}>
                    {p.model.open_weights ? (
                      <>
                        <circle cx={0} cy={0} r={DOT_R - 0.5} fill={C.paper} stroke={isHov ? C.accent : C.ink} strokeWidth={1.85} />
                        <LabGlyph lab={p.model.lab} color={isHov ? C.accent : C.ink} scale={0.92} />
                      </>
                    ) : (
                      <>
                        <circle cx={0} cy={0} r={DOT_R} fill={isHov ? C.accent : C.ink} stroke={C.paper} strokeWidth={1.25} />
                        <LabGlyph lab={p.model.lab} color={C.paper} scale={0.92} />
                      </>
                    )}
                  </g>
                </g>
              );
            })}

            {/* Direct labels with leader lines (their halos are drawn above, under the whiskers) */}
            {visibleLabels.map(({ p, pl }) => (
              <g
                key={`lb${p.model.model_id}`}
                data-label-for={p.model.model_id}
                opacity={dim(p.model.model_id)}
                style={{ transition: 'opacity 120ms' }}
                pointerEvents="none"
              >
                {pl.leader && (
                  <line data-leader-for={p.model.model_id} {...pl.leader} stroke={C.ink3} strokeWidth={1} />
                )}
                <text {...labelTextProps(pl.box)} fill={C.ink}>
                  {labelContent(p, pl)}
                </text>
              </g>
            ))}

            {target && layout.targetLabel && (
              <text {...targetLabelProps} fill={C.you}>
                Your target
              </text>
            )}
          </svg>
        )}
      </div>

      {/* T1 Dedicated Right-Side Inspector Rail (never overlaps the chart!) */}
      {view === 'chart' && uncertaintyMode === 'halo' && !isPca && inspectedPt && (
        <aside className="rounded-[12px] bg-card-soft p-4">
          <div className="text-[0.84375rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
            {hover ? 'Hovered model' : 'Selected model'}
          </div>
          <div className="mt-2 flex items-center gap-2.5">
            <LabBadge lab={inspectedPt.model.lab} openWeights={inspectedPt.model.open_weights} size={36} />
            <div className="min-w-0">
              <div className="text-[1.25rem] font-semibold leading-tight tracking-[-0.01em] text-ink">{inspectedPt.model.name}</div>
              <div className="text-[0.875rem] text-ink-3">
                {inspectedPt.model.lab} · {inspectedPt.model.open_weights ? 'Open weights' : 'Closed weights'}
              </div>
            </div>
          </div>
          <dl className="num mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-[0.9375rem]">
            <dt className="text-ink-2">{xTitle.short}</dt>
            <dd className="text-right">
              <strong className="font-semibold text-accent">{fmt(inspectedPt.x, digits)}</strong>
              {inspectedPt.xLo !== null && inspectedPt.xHi !== null && (
                <div className="text-[0.84375rem] text-ink-3">95% {interval(inspectedPt.xLo, inspectedPt.xHi)}</div>
              )}
            </dd>
            <dt className="text-ink-2">{yTitle.short}</dt>
            <dd className="text-right">
              <strong className="font-semibold text-accent">{fmt(inspectedPt.y, digits)}</strong>
              {inspectedPt.yLo !== null && inspectedPt.yHi !== null && (
                <div className="text-[0.84375rem] text-ink-3">95% {interval(inspectedPt.yLo, inspectedPt.yHi)}</div>
              )}
            </dd>
          </dl>
          {inspectedPt.model.summary && (
            <p className="mt-3 border-t border-rule pt-2.5 text-[0.875rem] leading-snug text-ink-2">
              {firstSentence(inspectedPt.model.summary)}
            </p>
          )}
          <button
            type="button"
            onClick={() => onSelectModel(inspectedPt.model)}
            className="mt-3 text-[0.9375rem] font-semibold text-accent underline underline-offset-2 hover:text-ink"
          >
            Open full profile card
          </button>
        </aside>
      )}
      </div>
    </Panel>
  );
}
