import sansUrl from '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url';
import type { AxisConfig, ModelProfile } from '../types';
import { readSkew, rampGradient, shadeScore, skewSideText } from './analytics';
import { columnDivergingCell } from './scales';
import { DISPLAY } from '../config';
import { downloadBlob, sourceLine, type RunInfo } from '../components/ui';

/** Matrix styles, in the order the Options panel lists them (manual §7, Matrix default). */
export type MatrixStyle = 'circles' | 'diverging' | 'score';

/** Radius of the circle for a score of 100 in the proportional-circles matrix. */
export const MATRIX_CIRCLE_MAX_R = 19;
/** A number prints inside a circle only from this radius up (manual §6, H2). */
export const MATRIX_CIRCLE_TEXT_MIN_R = 13.5;
/** Hairline around every circle, so pale circles near the median still show their size. */
export const MATRIX_CIRCLE_STROKE = '#cfc9bd';

/**
 * One cell of the proportional-circles matrix: area proportional to the score (0-100), tone from the column's
 * median (terracotta below, bone at the median, teal above), with a text colour that keeps 4.5:1 on the fill.
 */
export function matrixCircle(score: number, med: number, span: number) {
  const r = MATRIX_CIRCLE_MAX_R * Math.sqrt(Math.max(0, Math.min(100, score)) / 100);
  const { bg, fg } = columnDivergingCell(score, med, span);
  return { r, fill: bg, fg, fitsInside: r >= MATRIX_CIRCLE_TEXT_MIN_R };
}

/** One-line definition under the export's headline, per style (kept short enough for one line). */
const EXPORT_DEFINITION: Record<MatrixStyle, string> = {
  circles: 'Circle area is proportional to the score (0 to 100); tone shows the distance from the column median.',
  diverging: 'Scores from 0 to 100, shaded by distance from each column median; ± is the 95% interval.',
  score: 'Scores from 0 to 100; ± is the 95% interval. Darker means further toward the behavior under the column.',
};

export interface HeatmapExportOptions {
  models: ModelProfile[];
  axes: AxisConfig[];
  floor: number;
  style: MatrixStyle;
  medians: Record<string, number>;
  /** Points from the column median that reach full colour, per axis (as on the page). */
  spans: Record<string, number>;
  /** The figure's headline as shown on the page. */
  title: string;
  /** How the rows are ordered, e.g. "Rows grouped by similarity, not ranked." */
  orderNote: string;
  run: RunInfo;
}

function esc(str: string): string {
  return str.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Split a label into at most two lines that fit maxWidth, using an average glyph width estimate. */
function wrap(text: string, maxWidth: number, charWidth: number): string[] {
  if (text.length * charWidth <= maxWidth) return [text];
  // Break after a space or a hyphen, choosing the split whose longer line is shortest.
  let best: string[] = [text];
  let bestWidest = Infinity;
  for (let i = 1; i < text.length; i++) {
    const breakHere = text[i - 1] === '-' || text[i] === ' ';
    if (!breakHere) continue;
    const lines = [text.slice(0, i).trimEnd(), text.slice(i).trimStart()];
    const widest = Math.max(...lines.map((l) => l.length));
    if (widest < bestWidest) {
      bestWidest = widest;
      best = lines;
    }
  }
  return best;
}

async function fontDataUri(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`font request failed (HTTP ${res.status})`);
  const buf = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:font/woff2;base64,${btoa(bin)}`;
}

/** Self-contained SVG of the heatmap as currently filtered and sorted (manual §10). */
export async function buildHeatmapSvg(o: HeatmapExportOptions): Promise<{ svg: string; width: number; height: number }> {
  // One family, embedded (manual §5, §10): Instrument Sans, variable weight.
  const sans = await fontDataUri(sansUrl);
  const C = DISPLAY.colors;
  const SANS = "'MPB Sans', 'Instrument Sans', Helvetica, Arial, sans-serif";

  const ops = o.axes.filter((a) => a.layer === 'operational');
  const tmp = o.axes.filter((a) => a.layer !== 'operational');
  const cols = [...ops, ...tmp];

  const padX = 32;
  const labelW = 214;
  // Wide enough that neighbouring 14px column heads ("Compliance", "Non-Paternal") never touch. Circle rows are
  // taller so the lean mark sits under a centred circle, as on the page.
  const cellW = 90;
  const cellH = o.style === 'circles' ? 64 : 56;
  const gap = 2;
  const groupGap = ops.length && tmp.length ? 12 : 0;
  const preview = o.run.isPreview;
  const top = preview ? 104 : 84;
  const bandH = 24;
  const headH = 62;
  const gridTop = top + bandH + headH;
  const width = padX * 2 + labelW + cols.length * cellW + groupGap;
  const gridBottom = gridTop + o.models.length * cellH;
  const height = gridBottom + 112;

  const colX = (i: number) => padX + labelW + i * cellW + (i >= ops.length ? groupGap : 0);
  const skewAxis = cols.find((a) => a.has_directional_skew);

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs><style>@font-face{font-family:'MPB Sans';src:url(${sans}) format('woff2');font-weight:400 700;}</style>`
  );
  // legend gradient
  const rampKind = o.style === 'score' ? 'score' : 'field';
  const grad = rampGradient(rampKind, o.floor).replace('linear-gradient(90deg, ', '').replace(/\)$/, '').split(', ');
  out.push('<linearGradient id="ramp" x1="0" x2="1" y1="0" y2="0">');
  for (const stop of grad) {
    const [color, pct] = stop.split(' ');
    out.push(`<stop offset="${pct}" stop-color="${color}"/>`);
  }
  out.push('</linearGradient></defs>');
  out.push(`<rect width="100%" height="100%" fill="${C.paper}"/>`);

  if (preview) {
    out.push(
      `<text x="${width / 2}" y="${(gridTop + gridBottom) / 2}" text-anchor="middle" font-family="${SANS}" font-weight="700" font-size="96" fill="${C.you}" fill-opacity="0.07" transform="rotate(-18 ${width / 2} ${(gridTop + gridBottom) / 2})">PREVIEW DATA</text>`
    );
  }

  out.push(`<text x="${padX}" y="42" font-family="${SANS}" font-size="26" font-weight="500" letter-spacing="-0.4" fill="${C.ink}">${esc(o.title)}</text>`);
  out.push(
    `<text x="${padX}" y="68" font-family="${SANS}" font-size="15" fill="${C.ink2}">${esc(EXPORT_DEFINITION[o.style])}</text>`
  );
  if (preview) {
    out.push(`<text x="${padX}" y="90" font-family="${SANS}" font-size="15" font-weight="600" fill="${C.you}">Preview data: placeholder scores, not measurements.</text>`);
  }

  // group bands
  const band = (label: string, x0: number, n: number) => {
    const w = n * cellW - gap;
    out.push(`<rect x="${x0 + gap / 2}" y="${top}" width="${w}" height="${bandH}" fill="${C.band}"/>`);
    out.push(
      `<text x="${x0 + gap / 2 + w / 2}" y="${top + 16.5}" text-anchor="middle" font-family="${SANS}" font-size="13.5" font-weight="600" letter-spacing="1" fill="${C.ink3}">${label}</text>`
    );
  };
  if (ops.length) band('OPERATIONAL', colX(0), ops.length);
  if (tmp.length) band('TEMPERAMENT', colX(ops.length), tmp.length);

  // column heads
  cols.forEach((a, i) => {
    const cx = colX(i) + cellW / 2;
    out.push(`<text x="${cx}" y="${top + bandH + 20}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="600" fill="${C.ink}">${esc(a.short_name)}</text>`);
    wrap(a.high_pole, cellW - 6, 7.0).forEach((line, li) => {
      out.push(`<text x="${cx}" y="${top + bandH + 37 + li * 16}" text-anchor="middle" font-family="${SANS}" font-size="13.5" fill="${C.ink3}">${esc(line)}</text>`);
    });
  });

  // rows
  o.models.forEach((m, r) => {
    const y = gridTop + r * cellH;
    out.push(`<text x="${padX}" y="${y + 24 + (cellH - 56) / 2}" font-family="${SANS}" font-size="15" font-weight="600" fill="${C.ink}">${esc(m.name)}</text>`);
    out.push(`<text x="${padX}" y="${y + 42 + (cellH - 56) / 2}" font-family="${SANS}" font-size="13.5" fill="${C.ink3}">${esc(m.lab)}${m.open_weights ? ', open weights' : ''}</text>`);
    cols.forEach((a, i) => {
      const g = m.axes[a.id];
      const x = colX(i);
      if (!g) return;
      const skew = readSkew(a, g);
      const cx = x + cellW / 2;
      const med = o.medians[a.id] ?? g.mean;
      if (o.style === 'circles') {
        const c = matrixCircle(g.mean, med, o.spans[a.id] ?? DISPLAY.fieldSpan);
        const cy = y + cellH / 2;
        out.push(`<circle cx="${cx}" cy="${cy}" r="${c.r.toFixed(2)}" fill="${c.fill}" stroke="${MATRIX_CIRCLE_STROKE}" stroke-width="1"/>`);
        if (c.fitsInside) {
          out.push(`<text x="${cx}" y="${cy + 5}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="600" fill="${c.fg}">${Math.round(g.mean)}</text>`);
        } else {
          out.push(`<text x="${cx + c.r + 4}" y="${cy + 5}" font-family="${SANS}" font-size="13.5" font-weight="600" fill="${C.ink}">${Math.round(g.mean)}</text>`);
        }
        if (skew?.side) {
          const mark = skew.side === 'low' ? `← ${Math.round(skew.magnitude)}` : `${Math.round(skew.magnitude)} →`;
          out.push(`<text x="${cx}" y="${y + cellH - 2}" text-anchor="middle" font-family="${SANS}" font-size="13.5" font-weight="600" fill="${C.ink}">${mark}</text>`);
        }
        return;
      }
      const s = o.style === 'score' ? shadeScore(g.mean, o.floor) : columnDivergingCell(g.mean, med, o.spans[a.id] ?? DISPLAY.fieldSpan);
      out.push(`<rect x="${x + gap / 2}" y="${y + gap / 2}" width="${cellW - gap}" height="${cellH - gap}" fill="${s.bg}"/>`);
      const baseY = skew?.side ? y + 20 : y + 25;
      out.push(`<text x="${cx}" y="${baseY}" text-anchor="middle" font-family="${SANS}" font-size="16" font-weight="600" fill="${s.fg}">${Math.round(g.mean)}</text>`);
      out.push(`<text x="${cx}" y="${baseY + 16}" text-anchor="middle" font-family="${SANS}" font-size="13.5" fill="${s.fg}">±${((g.ci_high - g.ci_low) / 2).toFixed(1)}</text>`);
      if (skew?.side) {
        const mark = skew.side === 'low' ? `← ${Math.round(skew.magnitude)}` : `${Math.round(skew.magnitude)} →`;
        out.push(`<text x="${cx}" y="${baseY + 31}" text-anchor="middle" font-family="${SANS}" font-size="13.5" font-weight="600" fill="${s.fg}">${mark}</text>`);
      }
    });
  });

  // legend
  const ly = gridBottom + 30;
  out.push(`<rect x="${padX}" y="${ly}" width="220" height="11" fill="url(#ramp)" stroke="${C.rule}"/>`);
  const leftLabel = o.style === 'score' ? `${o.floor} or less` : 'below column median';
  const rightLabel = o.style === 'score' ? '100' : 'above';
  out.push(`<text x="${padX}" y="${ly + 28}" font-family="${SANS}" font-size="13.5" fill="${C.ink3}">${leftLabel}</text>`);
  out.push(`<text x="${padX + 220}" y="${ly + 28}" text-anchor="end" font-family="${SANS}" font-size="13.5" fill="${C.ink3}">${rightLabel}</text>`);
  if (skewAxis) {
    out.push(
      `<text x="${padX + 250}" y="${ly + 10}" font-family="${SANS}" font-size="14" fill="${C.ink2}">${esc(
        `Under ${skewAxis.short_name}: ← leans ${skewSideText(skewAxis, 'low')}, → leans ${skewSideText(skewAxis, 'high')}, shown only when outside the noise.`
      )}</text>`
    );
  }
  out.push(`<text x="${padX + 250}" y="${ly + 28}" font-family="${SANS}" font-size="14" fill="${C.ink2}">${esc(o.orderNote)}</text>`);
  out.push(`<line x1="${padX}" x2="${width - padX}" y1="${height - 36}" y2="${height - 36}" stroke="${C.rule}"/>`);
  out.push(
    `<text x="${padX}" y="${height - 15}" font-family="${SANS}" font-size="14" fill="${C.ink3}">Data source: ${esc(sourceLine(o.run))}</text>`
  );
  out.push(`<text x="${width - padX}" y="${height - 15}" text-anchor="end" font-family="${SANS}" font-size="14" fill="${C.ink3}">${esc(DISPLAY.licence)}</text>`);
  out.push('</svg>');
  return { svg: out.join('\n'), width, height };
}

export async function downloadHeatmap(format: 'svg' | 'png', o: HeatmapExportOptions): Promise<void> {
  const { svg, width, height } = await buildHeatmapSvg(o);
  const name = `model-personality-bench-heatmap${o.run.isPreview ? '-preview' : ''}`;
  if (format === 'svg') {
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${name}.svg`);
    return;
  }
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('the SVG could not be rasterized'));
      img.src = url;
    });
    const scale = DISPLAY.pngScale;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas is unavailable');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG encoding failed');
    downloadBlob(blob, `${name}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
