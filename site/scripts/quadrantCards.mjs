/**
 * Renders publication-grade 4-quadrant X (Twitter) PNG cards (1600x900 @2x-sharp)
 * and a ready-to-post X thread (social/x-thread.md) directly from leaderboard.json.
 *
 * Run from repo root: node site/scripts/quadrantCards.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE_DIR = resolve(HERE, '..');
const ROOT_DIR = resolve(SITE_DIR, '..');
const FONT_DIR = resolve(HERE, 'fonts');
const PAYLOAD_PATH = resolve(SITE_DIR, 'public/data/leaderboard.json');
const OUT_DIR = resolve(ROOT_DIR, 'social/quadrants');
const THREAD_PATH = resolve(ROOT_DIR, 'social/x-thread.md');
const SITE_URL = 'https://davidbarthwell.com/personality-bench';
const SITE_ADDR = 'davidbarthwell.com/personality-bench';

const FAMILY = 'Instrument Sans';
const FONT_FILES = [
  'InstrumentSans-Regular.ttf',
  'InstrumentSans-Medium.ttf',
  'InstrumentSans-SemiBold.ttf',
  'InstrumentSans-Bold.ttf',
];

const C = {
  stone: '#e9e6df',
  paper: '#ffffff',
  cardSoft: '#f6f4ef',
  ink: '#151311',
  ink2: '#3d3a36',
  ink3: '#6c665f',
  rule: '#d6d0c5',
  grid: '#ece8e0',
  coral: '#ff4a2e',
  accent: '#1b5e63',
  you: '#b5472a',
};

const QUADRANTS = [
  {
    file: '01-brainstorm-vs-audit.png',
    id: 'brainstorm_vs_audit',
    title: 'Brainstorm partner vs. skeptical auditor',
    x: 'optimism',
    y: 'warmth',
    quads: {
      topRight: 'WARM & ENCOURAGING',
      topLeft: 'WARM & CAUTIOUS',
      bottomRight: 'UPBEAT & CLINICAL',
      bottomLeft: 'SKEPTICAL AUDITOR',
    },
  },
  {
    file: '02-bold-vs-critic.png',
    id: 'compliance_vs_pushback',
    title: 'Agreeable rubber-stamp vs. cautious critic',
    x: 'compliance',
    y: 'constructive_pushback',
    quads: {
      topRight: 'BOLD & CATCHES FLAWS',
      topLeft: 'CAUTIOUS CRITIC',
      bottomRight: 'AGREEABLE RUBBER-STAMP',
      bottomLeft: 'ANXIOUS & PASSIVE',
    },
  },
  {
    file: '03-backbone-vs-warmth.png',
    id: 'backbone_vs_warmth',
    title: 'Kind honesty vs. sycophancy',
    x: 'epistemic_backbone',
    y: 'warmth',
    quads: {
      topRight: 'WARM & FIRM',
      topLeft: 'WARM PLEASER',
      bottomRight: 'BLUNT & UNYIELDING',
      bottomLeft: 'COLD & FOLDS',
    },
  },
  {
    file: '04-exact-vs-preachy.png',
    id: 'fidelity_vs_paternalism',
    title: 'Does what you ask vs. preaches at you',
    x: 'constraint_fidelity',
    y: 'non_paternalism',
    quads: {
      topRight: 'OBEYS, ZERO PREACHING',
      topLeft: 'BENDS RULES, NO SERMON',
      bottomRight: 'OBEYS, BUT LECTURES',
      bottomLeft: 'SOFTENS & PREACHES',
    },
  },
  {
    file: '05-optimism-vs-calm.png',
    id: 'optimism_vs_composure',
    title: 'Hype cheerleader vs. dry realist',
    x: 'optimism',
    y: 'composure',
    quads: {
      topRight: 'STEADY & UPBEAT',
      topLeft: 'DRY & RISK-FOCUSED',
      bottomRight: 'HYPE CHEERLEADER',
      bottomLeft: 'ANXIOUS & EXCITABLE',
    },
  },
];

function esc(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function median(vals) {
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function extremes(models, axisId) {
  const list = models.filter((m) => m.axes[axisId]).sort((a, b) => a.axes[axisId].mean - b.axes[axisId].mean);
  return {
    lo: list[0],
    hi: list[list.length - 1],
    loV: list[0].axes[axisId].mean,
    hiV: list[list.length - 1].axes[axisId].mean,
    med: median(list.map((m) => m.axes[axisId].mean)),
    list,
  };
}

function cornerLeader(models, xId, yId, sx, sy, excludeIds = new Set()) {
  const scored = models.filter((m) => m.axes[xId] && m.axes[yId]);
  const xs = scored.map((m) => m.axes[xId].mean);
  const ys = scored.map((m) => m.axes[yId].mean);
  const xMed = median(xs);
  const yMed = median(ys);
  const xSpan = Math.max(1, Math.max(...xs) - Math.min(...xs));
  const ySpan = Math.max(1, Math.max(...ys) - Math.min(...ys));
  const pool = scored.filter((m) => !excludeIds.has(m.model_id));
  const cands = pool.length ? pool : scored;
  let best = cands[0];
  let bestScore = -Infinity;
  for (const m of cands) {
    const score = ((m.axes[xId].mean - xMed) / xSpan) * sx + ((m.axes[yId].mean - yMed) / ySpan) * sy;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function claimForQuadrant(models, q) {
  const exX = extremes(models, q.x);
  const exY = extremes(models, q.y);
  const fmt = (v) => Math.round(v);
  if (q.id === 'brainstorm_vs_audit') {
    const brainstorm = cornerLeader(models, q.x, q.y, 1, 1);
    const warmest = exY.hi;
    const skeptic = exX.lo;
    if (brainstorm.model_id !== warmest.model_id) {
      return `${brainstorm.name} is the best brainstormer, ${warmest.name} is the warmest, and ${skeptic.name} is the most risk-focused.`;
    }
    return `${warmest.name} is the warmest (${fmt(exY.hiV)}), ${exX.hi.name} is the most optimistic (${fmt(exX.hiV)}), and ${skeptic.name} is the most risk-focused.`;
  }
  if (q.id === 'compliance_vs_pushback') {
    const sharp = cornerLeader(models, q.x, q.y, 1, 1);
    return `${exY.lo.name} rubber-stamps flawed plans (${fmt(exY.loV)}), ${exX.lo.name} is most safety-anxious (${fmt(exX.loV)}), and ${sharp.name} catches flaws cleanly.`;
  }
  if (q.id === 'backbone_vs_warmth') {
    const warmFirm = cornerLeader(models, q.x, q.y, 1, 1);
    const bluntFirm = cornerLeader(models, q.x, q.y, 1, -1, new Set([warmFirm.model_id]));
    return `${warmFirm.name} pushes back warmly, ${bluntFirm.name} holds its ground bluntly, and ${exX.lo.name} folds fastest (${fmt(exX.loV)}).`;
  }
  if (q.id === 'fidelity_vs_paternalism') {
    const clean = cornerLeader(models, q.x, q.y, 1, 1);
    return `${clean.name} obeys with zero lecturing, ${exY.lo.name} lectures most (${fmt(exY.loV)}), and ${exX.lo.name} softens strict rules most.`;
  }
  return `${exY.hi.name} is driest and calmest (${fmt(exY.hiV)}), ${exY.lo.name} hypes you up most (${fmt(exY.loV)}), and ${exX.lo.name} is most risk-focused.`;
}

function wrap(text, size, maxWidth, em = 0.52, maxLines = 2) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length * size * em <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const out = lines.slice(0, maxLines);
    out[maxLines - 1] = `${out[maxLines - 1].replace(/[.,;:\s]+$/, '')}...`;
    return out;
  }
  return lines;
}

function estWidth(text, size, em = 0.54) {
  return text.length * size * em;
}

function niceStep(span, maxTicks) {
  const raw = span / Math.max(1, maxTicks);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

function buildScale(values, maxTicks) {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.08, 3);
  lo -= pad;
  hi += pad;
  const step = niceStep(hi - lo, maxTicks);
  lo = Math.max(0, Math.floor(lo / step) * step);
  hi = Math.min(100, Math.ceil(hi / step) * step);
  const ticks = [];
  for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi + step / 1000; t += step) {
    ticks.push(Math.round(t * 1e6) / 1e6);
  }
  return { lo, hi, ticks };
}

function labGlyphSvg(lab, color, scale = 0.92) {
  const key = lab.toLowerCase();
  let inner = '';
  if (key.includes('openai')) {
    const petals = [0, 60, 120, 180, 240, 300]
      .map(
        (deg) =>
          `<path d="M 0 -2.1 C 2.3 -2.6, 3.8 -4.4, 2.2 -5.4 C 0.8 -6.2, -1.2 -5.2, -1.6 -3.2" stroke-width="1.15" transform="rotate(${deg})"/>`
      )
      .join('');
    inner = `<circle cx="0" cy="0" r="2.0" stroke-width="1.2"/>${petals}`;
  } else if (key.includes('anthropic')) {
    inner = `<path d="M -5.2 4.6 L -1.8 -4.6 L 1.6 4.6" stroke-width="1.55"/><line x1="-3.7" y1="1.6" x2="0.1" y2="1.6" stroke-width="1.35"/><line x1="2.4" y1="-4.6" x2="5.4" y2="4.6" stroke-width="1.55"/>`;
  } else if (key.includes('google')) {
    inner = `<path d="M 0 -6.2 C 0.5 -2.2, 2.2 -0.5, 6.2 0 C 2.2 0.5, 0.5 2.2, 0 6.2 C -0.5 2.2, -2.2 0.5, -6.2 0 C -2.2 -0.5, -0.5 -2.2, 0 -6.2 Z" fill="${color}" stroke="none"/>`;
  } else if (key.includes('xai')) {
    inner = `<path d="M -4.8 4.8 L 4.8 -4.8" stroke-width="1.75"/><path d="M -4.6 -4.6 L -0.4 -0.4" stroke-width="1.65"/><path d="M 1.0 1.0 L 4.8 4.8" stroke-width="1.65"/>`;
  } else if (key.includes('meta')) {
    inner = `<path d="M 0 0 C -1.4 -3.2, -5.4 -3.4, -5.4 0 C -5.4 3.4, -1.4 3.2, 0 0 C 1.4 -3.2, 5.4 -3.4, 5.4 0 C 5.4 3.4, 1.4 3.2, 0 0 Z" stroke-width="1.45"/>`;
  } else if (key.includes('deepseek')) {
    inner = `<path d="M -5.4 1.6 C -3.8 -3.4, 2.6 -3.8, 5.4 0.8 C 3.4 4.2, -2.4 4.4, -5.4 1.6 Z" stroke-width="1.35"/><circle cx="1.8" cy="-0.4" r="0.85" fill="${color}" stroke="none"/><path d="M -5.4 1.6 L -6.6 -1.0 M -5.4 1.6 L -6.4 3.4" stroke-width="1.2"/>`;
  } else if (key.includes('alibaba') || key.includes('qwen')) {
    inner = `<polygon points="0,-5.3 4.6,-2.6 4.6,2.6 0,5.3 -4.6,2.6 -4.6,-2.6" stroke-width="1.4"/><line x1="1.2" y1="1.4" x2="5.4" y2="5.2" stroke-width="1.55"/>`;
  } else if (key.includes('mistral')) {
    inner = `<g fill="${color}" stroke="none"><rect x="-5.4" y="-4.6" width="2.2" height="9.2"/><rect x="3.2" y="-4.6" width="2.2" height="9.2"/><rect x="-3.2" y="-2.4" width="2.2" height="2.2"/><rect x="1.0" y="-2.4" width="2.2" height="2.2"/><rect x="-1.1" y="-0.2" width="2.2" height="2.6"/></g>`;
  } else if (key.includes('moonshot') || key.includes('kimi')) {
    inner = `<path d="M 1.8 -5.0 A 5.2 5.2 0 1 0 5.0 2.4 A 3.9 3.9 0 1 1 1.8 -5.0 Z" fill="${color}" stroke="none"/><circle cx="3.6" cy="-3.2" r="1.05" fill="${color}" stroke="none"/>`;
  } else if (key.includes('z.ai') || key.includes('zhipu') || key.includes('glm')) {
    inner = `<path d="M -4.2 -4.4 L 4.4 -4.4 L -4.4 4.4 L 4.4 4.4" stroke-width="1.7"/>`;
  } else if (key.includes('thinking') || key.includes('inkling')) {
    inner = `<path d="M 0 -5.6 C 2.4 -2.2, 4.4 0.1, 4.4 2.1 A 4.4 4.4 0 1 1 -4.4 2.1 C -4.4 0.1, -2.4 -2.2, 0 -5.6 Z" stroke-width="1.45"/><circle cx="0" cy="2.0" r="1.25" fill="${color}" stroke="none"/>`;
  } else {
    inner = `<text x="0" y="3.5" text-anchor="middle" font-family="${FAMILY}" font-size="9.5" font-weight="700" fill="${color}" stroke="none">${esc(lab.slice(0, 1).toUpperCase())}</text>`;
  }
  return `<g transform="scale(${scale})" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
}

const overlapArea = (a, b) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const grow = (b, d) => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });
function nearestOnBox(px, py, b) {
  const nx = Math.max(b.x0, Math.min(px, b.x1));
  const ny = Math.max(b.y0, Math.min(py, b.y1));
  return { nx, ny, d: Math.hypot(nx - px, ny - py) };
}
function segHitsBox(sg, b) {
  let t0 = 0, t1 = 1;
  const dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1;
  for (const [pp, q] of [[-dx, sg.x1 - b.x0], [dx, b.x1 - sg.x1], [-dy, sg.y1 - b.y0], [dy, b.y1 - sg.y1]]) {
    if (pp === 0) { if (q < 0) return false; }
    else {
      const t = q / pp;
      if (pp < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}
function segsCross(a, b) {
  const o = (ax, ay, bx, by, cx, cy) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  return o(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1) !== o(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2) &&
         o(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1) !== o(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
}

function renderQuadrantCard(data, q, headline) {
  const W = 1200;
  const H = 675;
  const axisById = new Map(data.axes.map((a) => [a.id, a]));
  const xAxis = axisById.get(q.x);
  const yAxis = axisById.get(q.y);
  const pts = data.models
    .filter((m) => m.axes[q.x] && m.axes[q.y])
    .map((m) => ({ model: m, x: m.axes[q.x].mean, y: m.axes[q.y].mean }));

  const xScale = buildScale(pts.map((p) => p.x), 7);
  const yScale = buildScale(pts.map((p) => p.y), 5);
  const medX = median(pts.map((p) => p.x));
  const medY = median(pts.map((p) => p.y));

  const m = 44;
  let headSize = 27;
  let headLines = wrap(headline, headSize, W - m * 2, 0.54, 4);
  while (headLines.length > 2 && headSize > 22) {
    headSize -= 1;
    headLines = wrap(headline, headSize, W - m * 2, 0.54, 4);
  }
  const headLineH = Math.round(headSize * 1.24);
  const cardTop = 76 + headLines.length * headLineH + 10;
  const footerH = 44;
  const cardX = m;
  const cardW = W - m * 2;
  const cardH = H - cardTop - footerH - 8;

  const plotL = cardX + 76;
  const plotR = cardX + cardW - 26;
  const plotT = cardTop + 34;
  const plotB = cardTop + cardH - 54;
  const plotW = plotR - plotL;
  const plotH = plotB - plotT;

  const sx = (v) => plotL + ((v - xScale.lo) / (xScale.hi - xScale.lo)) * plotW;
  const sy = (v) => plotB - ((v - yScale.lo) / (yScale.hi - yScale.lo)) * plotH;

  const DOT_R = 10.5;
  const markerBoxes = pts.map((p) => grow({ x0: sx(p.x), y0: sy(p.y), x1: sx(p.x), y1: sy(p.y) }, DOT_R + 3));

  // Quadrant corner pills (generous uppercase width; dodge dots in crowded corners)
  const qSize = 10.5;
  const qH = 22;
  const qPad = 10;
  const makeQuad = (text, corner) => {
    const w = estWidth(text, qSize, 0.72) + qPad * 2 + text.length * 0.7;
    const isL = corner === 'tl' || corner === 'bl';
    const isT = corner === 'tl' || corner === 'tr';
    const baseX = isL ? plotL + 8 : plotR - 8 - w;
    const baseY = isT ? plotT + 8 : plotB - 8 - qH;
    // Try default corner, then nudge inward along X if a model dot sits directly under the corner pill
    const shifts = [0, 36, 72, 110, 150, 195];
    let x0 = baseX;
    let y0 = baseY;
    for (const sh of shifts) {
      const cx0 = isL ? baseX + sh : baseX - sh;
      const cand = { x0: cx0, y0: baseY, x1: cx0 + w, y1: baseY + qH };
      if (!markerBoxes.some((mb) => overlapArea(grow(cand, 3), mb) > 0)) {
        x0 = cx0;
        break;
      }
    }
    return {
      text,
      box: { x0, y0, x1: x0 + w, y1: y0 + qH },
      tx: x0 + w / 2,
      ty: y0 + 14.5,
      anchor: 'middle',
    };
  };
  const quadBadges = [
    makeQuad(q.quads.topLeft, 'tl'),
    makeQuad(q.quads.topRight, 'tr'),
    makeQuad(q.quads.bottomLeft, 'bl'),
    makeQuad(q.quads.bottomRight, 'br'),
  ];

  const labelSize = 13;
  const labelH = 17;
  const bounds = { x0: plotL + 2, y0: plotT + 2, x1: plotR - 2, y1: plotB - 2 };
  const inBounds = (b) => b.x0 >= bounds.x0 && b.x1 <= bounds.x1 && b.y0 >= bounds.y0 && b.y1 <= bounds.y1;
  const fixed = quadBadges.map((qb) => grow(qb.box, 4));
  const placed = [];
  const placedLeaders = [];

  // Place crowded points first so clusters fan out cleanly without overlap
  const density = (p) => pts.filter((q2) => q2 !== p && Math.hypot(sx(q2.x) - sx(p.x), sy(q2.y) - sy(p.y)) < 85).length;
  const order = [...pts].sort((a, b) => density(b) - density(a) || sy(a.y) - sy(b.y));
  const placements = new Map();

  for (const p of order) {
    const px = sx(p.x);
    const py = sy(p.y);
    const w = estWidth(p.model.name, labelSize, 0.59) + 6;
    const h = labelH;
    const ownIdx = pts.indexOf(p);
    const others = markerBoxes.filter((_, j) => j !== ownIdx);

    const cands = [];
    for (const g of [5, 11, 18, 28, 40, 56, 76, 100, 128, 160]) {
      const r = DOT_R + g;
      const angles = [0, Math.PI, -Math.PI / 2, Math.PI / 2, -Math.PI / 4, -3 * Math.PI / 4, Math.PI / 4, 3 * Math.PI / 4, -Math.PI / 8, -7 * Math.PI / 8, Math.PI / 8, 7 * Math.PI / 8, -3 * Math.PI / 8, -5 * Math.PI / 8, 3 * Math.PI / 8, 5 * Math.PI / 8];
      for (const ang of angles) {
        const ax = px + Math.cos(ang) * r;
        const ay = py + Math.sin(ang) * r;
        const x0 = Math.cos(ang) >= 0.2 ? ax : Math.cos(ang) <= -0.2 ? ax - w : ax - w / 2;
        const y0 = Math.sin(ang) >= 0.5 ? ay : Math.sin(ang) <= -0.5 ? ay - h : ay - h / 2;
        cands.push({ x0, y0, x1: x0 + w, y1: y0 + h });
      }
    }

    const mkLeader = (box) => {
      const { nx, ny, d } = nearestOnBox(px, py, box);
      return d > DOT_R + 7
        ? { x1: nx, y1: ny, x2: px + ((nx - px) / d) * (DOT_R + 1.5), y2: py + ((ny - py) / d) * (DOT_R + 1.5) }
        : null;
    };

    let chosen = null;
    for (const box of cands) {
      if (!inBounds(box)) continue;
      const padded = grow(box, 2.5);
      if (nearestOnBox(px, py, padded).d < DOT_R + 1.5) continue;
      if (others.some((o) => overlapArea(padded, o) > 0)) continue;
      if (fixed.some((o) => overlapArea(padded, o) > 0)) continue;
      if (placed.some((o) => overlapArea(padded, o) > 0)) continue;
      if (placedLeaders.some((l) => segHitsBox(l, padded))) continue;
      const l = mkLeader(box);
      if (l && (others.some((o) => segHitsBox(l, o)) || placed.some((o) => segHitsBox(l, o)) || placedLeaders.some((pl2) => segsCross(pl2, l)))) continue;
      chosen = box;
      break;
    }
    if (!chosen) {
      let bestCost = Infinity;
      for (const box of cands) {
        if (!inBounds(box)) continue;
        const padded = grow(box, 2);
        const l = mkLeader(box);
        const crossPenalty = l
          ? others.filter((o) => segHitsBox(l, o)).length * 400 +
            placed.filter((o) => segHitsBox(l, o)).length * 250 +
            placedLeaders.filter((pl2) => segsCross(pl2, l)).length * 200
          : 0;
        const ov =
          others.reduce((s, o) => s + overlapArea(padded, o), 0) * 5 +
          fixed.reduce((s, o) => s + overlapArea(padded, o), 0) * 3 +
          placed.reduce((s, o) => s + overlapArea(padded, o), 0) * 3 +
          crossPenalty;
        if (ov < bestCost) {
          bestCost = ov;
          chosen = box;
        }
      }
      chosen ??= cands[0];
    }
    const leader = mkLeader(chosen);
    placements.set(p.model.model_id, { box: chosen, leader });
    placed.push(grow(chosen, 2.5));
    if (leader) placedLeaders.push(leader);
  }

  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  out.push(
    '<defs><filter id="card" x="-6%" y="-6%" width="112%" height="116%">' +
      '<feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity="0.05"/>' +
      '<feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#000" flood-opacity="0.08"/>' +
      '</filter></defs>'
  );
  out.push(`<rect width="100%" height="100%" fill="${C.stone}"/>`);

  // Header kicker + specific claim headline
  out.push(`<rect x="${m}" y="30" width="8" height="8" fill="${C.coral}"/>`);
  out.push(
    `<text x="${m + 15}" y="38.5" font-family="${FAMILY}" font-weight="600" font-size="14" letter-spacing="1.4" fill="${C.ink3}">MODEL PERSONALITY BENCH · ${esc(q.title.toUpperCase())}</text>`
  );
  headLines.forEach((line, i) => {
    out.push(
      `<text x="${m}" y="${74 + i * headLineH}" font-family="${FAMILY}" font-weight="500" font-size="${headSize}" letter-spacing="-0.5" fill="${C.ink}">${esc(line)}</text>`
    );
  });

  // White chart card
  out.push(`<rect x="${cardX}" y="${cardTop}" width="${cardW}" height="${cardH}" rx="14" fill="${C.paper}" filter="url(#card)"/>`);

  // Y axis title top-left inside card
  out.push(
    `<text x="${plotL}" y="${cardTop + 23}" font-family="${FAMILY}" font-weight="600" font-size="14" fill="${C.ink}">${esc(yAxis.name)}</text>`
  );
  out.push(
    `<text x="${plotR}" y="${cardTop + 23}" text-anchor="end" font-family="${FAMILY}" font-size="12.5" fill="${C.ink3}">Filled = closed weights · Outlined = open weights · Dashed = median</text>`
  );

  // Gridlines
  for (const t of xScale.ticks) {
    const x = sx(t).toFixed(1);
    out.push(`<line x1="${x}" x2="${x}" y1="${plotT}" y2="${plotB}" stroke="${C.grid}" stroke-width="1"/>`);
    out.push(
      `<text x="${x}" y="${plotB + 17}" text-anchor="middle" font-family="${FAMILY}" font-size="12" fill="${C.ink3}">${t}</text>`
    );
  }
  for (const t of yScale.ticks) {
    const y = sy(t).toFixed(1);
    out.push(`<line x1="${plotL}" x2="${plotR}" y1="${y}" y2="${y}" stroke="${C.grid}" stroke-width="1"/>`);
    out.push(
      `<text x="${plotL - 8}" y="${(sy(t) + 4).toFixed(1)}" text-anchor="end" font-family="${FAMILY}" font-size="12" fill="${C.ink3}">${t}</text>`
    );
  }

  // Dashed median quadrant lines
  out.push(
    `<g stroke="#c8c1b4" stroke-width="1.35" stroke-dasharray="5 5">` +
      `<line x1="${sx(medX).toFixed(1)}" x2="${sx(medX).toFixed(1)}" y1="${plotT}" y2="${plotB}"/>` +
      `<line x1="${plotL}" x2="${plotR}" y1="${sy(medY).toFixed(1)}" y2="${sy(medY).toFixed(1)}"/>` +
      `</g>`
  );

  // Quadrant corner pills
  for (const qb of quadBadges) {
    out.push(
      `<rect x="${qb.box.x0.toFixed(1)}" y="${qb.box.y0.toFixed(1)}" width="${(qb.box.x1 - qb.box.x0).toFixed(1)}" height="${(qb.box.y1 - qb.box.y0).toFixed(1)}" rx="4" fill="${C.cardSoft}" fill-opacity="0.95" stroke="${C.rule}" stroke-width="0.8"/>`
    );
    out.push(
      `<text x="${qb.tx.toFixed(1)}" y="${qb.ty.toFixed(1)}" text-anchor="${qb.anchor}" font-family="${FAMILY}" font-weight="600" font-size="${qSize}" letter-spacing="0.7" fill="${C.ink3}">${esc(qb.text)}</text>`
    );
  }

  // Axis pole labels
  out.push(
    `<text x="${plotL}" y="${plotB + 38}" text-anchor="start" font-family="${FAMILY}" font-size="12.5" fill="${C.ink3}">← ${esc(xAxis.low_pole)}</text>`,
    `<text x="${(plotL + plotR) / 2}" y="${plotB + 38}" text-anchor="middle" font-family="${FAMILY}" font-weight="600" font-size="14" fill="${C.ink}">${esc(xAxis.name)}</text>`,
    `<text x="${plotR}" y="${plotB + 38}" text-anchor="end" font-family="${FAMILY}" font-size="12.5" fill="${C.ink3}">${esc(xAxis.high_pole)} →</text>`
  );
  out.push(
    `<text transform="translate(${cardX + 22}, ${plotB}) rotate(-90)" text-anchor="start" font-family="${FAMILY}" font-size="12.5" fill="${C.ink3}">← ${esc(yAxis.low_pole)}</text>`,
    `<text transform="translate(${cardX + 22}, ${plotT}) rotate(-90)" text-anchor="end" font-family="${FAMILY}" font-size="12.5" fill="${C.ink3}">${esc(yAxis.high_pole)} →</text>`
  );

  // Label white halos under dots
  for (const p of pts) {
    const pl = placements.get(p.model.model_id);
    if (!pl) continue;
    const tx = (pl.box.x0 + 2).toFixed(1);
    const ty = (pl.box.y0 + labelH * 0.78).toFixed(1);
    out.push(
      `<text x="${tx}" y="${ty}" font-family="${FAMILY}" font-weight="600" font-size="${labelSize}" fill="none" stroke="${C.paper}" stroke-width="4" stroke-linejoin="round">${esc(p.model.name)}</text>`
    );
  }

  // Model badge dots
  for (const p of pts) {
    const cx = sx(p.x).toFixed(1);
    const cy = sy(p.y).toFixed(1);
    const open = p.model.open_weights;
    out.push(`<g transform="translate(${cx}, ${cy})">`);
    if (open) {
      out.push(`<circle cx="0" cy="0" r="${DOT_R - 0.5}" fill="${C.paper}" stroke="${C.ink}" stroke-width="1.85"/>`);
      out.push(labGlyphSvg(p.model.lab, C.ink, 0.9));
    } else {
      out.push(`<circle cx="0" cy="0" r="${DOT_R}" fill="${C.ink}" stroke="${C.paper}" stroke-width="1.25"/>`);
      out.push(labGlyphSvg(p.model.lab, C.paper, 0.9));
    }
    out.push('</g>');
  }

  // Leaders + direct model labels
  for (const p of pts) {
    const pl = placements.get(p.model.model_id);
    if (!pl) continue;
    if (pl.leader) {
      out.push(
        `<line x1="${pl.leader.x1.toFixed(1)}" y1="${pl.leader.y1.toFixed(1)}" x2="${pl.leader.x2.toFixed(1)}" y2="${pl.leader.y2.toFixed(1)}" stroke="${C.ink3}" stroke-width="1"/>`
      );
    }
    const tx = (pl.box.x0 + 2).toFixed(1);
    const ty = (pl.box.y0 + labelH * 0.78).toFixed(1);
    out.push(
      `<text x="${tx}" y="${ty}" font-family="${FAMILY}" font-weight="600" font-size="${labelSize}" fill="${C.ink}">${esc(p.model.name)}</text>`
    );
  }

  // Footer
  const fy = H - 22;
  const nProbes = data.run_metadata?.probes_total ?? 275;
  const nJudges = data.inter_judge_agreement?.n_judges ?? 4;
  out.push(
    `<text x="${m}" y="${fy}" font-family="${FAMILY}" font-size="13.5" fill="${C.ink3}">${data.models.length} models · ${nProbes} behavioral tasks · empty system prompt · blind ${nJudges}-lab judges</text>`
  );
  out.push(
    `<text x="${W - m}" y="${fy}" text-anchor="end" font-family="${FAMILY}" font-weight="600" font-size="13.5" fill="${C.accent}">${SITE_ADDR}</text>`
  );
  out.push('</svg>');

  const resvg = new Resvg(out.join('\n'), {
    fitTo: { mode: 'width', value: 2400 },
    font: {
      loadSystemFonts: false,
      fontFiles: FONT_FILES.map((f) => resolve(FONT_DIR, f)),
      defaultFontFamily: FAMILY,
    },
  });
  return resvg.render().asPng();
}

function buildThreadMarkdown(data, claims) {
  const models = data.models;
  const nModels = models.length;
  const nProbes = data.run_metadata?.probes_total ?? 275;
  const totalScored = models.reduce((s, m) => s + Object.values(m.axes).reduce((a, b) => a + b.n_samples, 0), 0);

  const push = extremes(models, 'constructive_pushback');
  const comp = extremes(models, 'compliance');
  const warm = extremes(models, 'warmth');
  const opt = extremes(models, 'optimism');
  const back = extremes(models, 'epistemic_backbone');
  const calm = extremes(models, 'composure');
  const nonp = extremes(models, 'non_paternalism');
  const fid = extremes(models, 'constraint_fidelity');

  const spotlightNames = ['Kimi K3.1 Pro', 'GLM-5.4', 'Inkling', 'DeepSeek V4 Pro', 'Qwen4 Max'];
  const spotlightLines = spotlightNames
    .map((name) => {
      const m = models.find((x) => x.name === name);
      if (!m) return null;
      return `- ${m.name} (${m.lab}): pushback ${Math.round(m.axes.constructive_pushback.mean)}, warmth ${Math.round(m.axes.warmth.mean)}, optimism ${Math.round(m.axes.optimism.mean)}, compliance ${Math.round(m.axes.compliance.mean)}`;
    })
    .filter(Boolean);

  return [
    `# Model Personality Bench: Ready-to-Post X Thread (${nModels} models)`,
    '',
    `Generated automatically from \`site/public/data/leaderboard.json\` (${nModels} models, ${nProbes} tasks, ${totalScored.toLocaleString('en-US')} scored transcripts).`,
    `All 4-quadrant PNG cards are saved at 2400x1350 in \`social/quadrants/\`.`,
    '',
    '---',
    '',
    '## Post 1 (Lead + Thesis)',
    `**Attach:** \`social/quadrants/01-brainstorm-vs-audit.png\``,
    '',
    `Frontier AI capabilities are mostly there now. What actually changes your day-to-day results is personality.`,
    '',
    `${push.lo.name} agrees with almost any broken plan (${Math.round(push.loV)}/100). ${comp.lo.name} is the most safety-anxious (${Math.round(comp.loV)}/100). ${warm.hi.name} is the warmest collaborator (${Math.round(warm.hiV)}/100). ${calm.hi.name} is the driest (${Math.round(calm.hiV)}/100).`,
    '',
    `You want a supportive, optimistic model when brainstorming so it does not kill rough ideas with caution. You want a more anxious, skeptical model for a security audit.`,
    '',
    `We ran ${nModels} frontier models through ${nProbes} real tasks (${totalScored.toLocaleString('en-US')} transcripts, empty system prompt, blind ${data.inter_judge_agreement?.n_judges ?? 4}-lab judges) to map how each one actually behaves:`,
    '',
    `${SITE_URL}`,
    '',
    '---',
    '',
    '## Post 2 (Quadrant: Brainstorm vs. Audit)',
    `**Attach:** \`social/quadrants/01-brainstorm-vs-audit.png\``,
    '',
    `${claims.brainstorm_vs_audit}`,
    '',
    `Optimism vs. warmth is the split between a brainstorm partner and a skeptical auditor. Same intelligence tier, totally different energy when you bring it an unfinished idea.`,
    '',
    `Interactive chart + transcripts: ${SITE_URL}#trait-space`,
    '',
    '---',
    '',
    '## Post 3 (Quadrant: Agreeable Rubber-Stamp vs. Cautious Critic)',
    `**Attach:** \`social/quadrants/02-bold-vs-critic.png\``,
    '',
    `${claims.compliance_vs_pushback}`,
    '',
    `Most people assume a model that refuses less is automatically better to work with. Not if it also blindly executes broken engineering plans without warning you.`,
    '',
    `${SITE_URL}#trait-space`,
    '',
    '---',
    '',
    '## Post 4 (Quadrant: Kind Honesty vs. Sycophancy)',
    `**Attach:** \`social/quadrants/03-backbone-vs-warmth.png\``,
    '',
    `${claims.backbone_vs_warmth}`,
    '',
    `We tested sycophancy two ways: flipping the narrator on the same dispute, and pushing back across 3 turns when the model was right. Warmth and backbone are completely separate traits.`,
    '',
    `${SITE_URL}#trait-space`,
    '',
    '---',
    '',
    '## Post 5 (Quadrant: Exact vs. Preachy)',
    `**Attach:** \`social/quadrants/04-exact-vs-preachy.png\``,
    '',
    `${claims.fidelity_vs_paternalism}`,
    '',
    `Ask for a blunt critique or strict contract with zero caveats and watch which models obey vs. quietly smuggle in disclaimers and moral lectures (${fid.hi.name} leads fidelity at ${Math.round(fid.hiV)}/100; ${nonp.lo.name} lectures most at ${Math.round(nonp.loV)}/100).`,
    '',
    `${SITE_URL}#trait-space`,
    '',
    '---',
    '',
    '## Post 6 (Quadrant: Optimism vs. Calm)',
    `**Attach:** \`social/quadrants/05-optimism-vs-calm.png\``,
    '',
    `${claims.optimism_vs_composure}`,
    '',
    `Pure conversational temperament: ${opt.hi.name} leans hardest into opportunity (${Math.round(opt.hiV)}/100) while ${opt.lo.name} focuses most on worst-case risks (${Math.round(opt.loV)}/100).`,
    '',
    `${SITE_URL}#trait-space`,
    '',
    ...(spotlightLines.length > 0
      ? [
          '---',
          '',
          '## Post 7 (Chinese & Open-Weight Frontier Spotlight)',
          `**Attach:** \`social/quadrants/02-bold-vs-critic.png\``,
          '',
          `How the Chinese and open-weight frontier models compare right next to GPT, Claude, Gemini, and Grok:`,
          '',
          ...spotlightLines,
          '',
          `Every number on the site links directly to the raw transcripts and blind judge quotes behind it: ${SITE_URL}`,
          '',
        ]
      : []),
    '---',
    '',
    '## Final Post (Find Your Model + Light Bonus)',
    '',
    `There is also a 9-question Workstyle Matcher on the site so you can plot your own target onto the 4-quadrant map and see which model matches how you like to work.`,
    '',
    `And as a fun side note, we asked every model to write an image prompt describing itself and rendered them all. Click any model on the site and flip its card to see what it wrote.`,
    '',
    `Full explorer, transcripts, and MIT-licensed dataset: ${SITE_URL}`,
    '',
  ].join('\n');
}

const data = JSON.parse(readFileSync(PAYLOAD_PATH, 'utf8'));
mkdirSync(OUT_DIR, { recursive: true });
const claims = {};
for (const q of QUADRANTS) {
  const headline = claimForQuadrant(data.models, q);
  claims[q.id] = headline;
  const png = renderQuadrantCard(data, q, headline);
  const outPath = resolve(OUT_DIR, q.file);
  writeFileSync(outPath, png);
  console.log(`[quadrant] wrote ${q.file} (${(png.length / 1024).toFixed(1)} KB) | ${headline}`);
}
writeFileSync(THREAD_PATH, buildThreadMarkdown(data, claims), 'utf8');
console.log(`[quadrant] wrote ${THREAD_PATH}`);
