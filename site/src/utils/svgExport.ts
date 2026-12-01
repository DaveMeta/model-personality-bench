import sansUrl from '@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2?url';
import serifUrl from '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2?url';
import type { AxisConfig, ModelProfile } from '../types';
import { readSkew, rampGradient, shadeField, shadeScore, skewSideText } from './analytics';
import { DISPLAY } from '../config';
import { downloadBlob, sourceLine, type RunInfo } from '../components/ui';

export interface HeatmapExportOptions {
  models: ModelProfile[];
  axes: AxisConfig[];
  floor: number;
  shade: 'score' | 'field';
  medians: Record<string, number>;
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
  const [sans, serif] = await Promise.all([fontDataUri(sansUrl), fontDataUri(serifUrl)]);
  const C = DISPLAY.colors;
  const SANS = "'MPB Sans', 'Source Sans 3', Helvetica, Arial, sans-serif";
  const SERIF = "'MPB Serif', 'Source Serif 4', Georgia, serif";

  const ops = o.axes.filter((a) => a.layer === 'operational');
  const tmp = o.axes.filter((a) => a.layer !== 'operational');
  const cols = [...ops, ...tmp];

  const padX = 32;
  const labelW = 210;
  const cellW = 80;
  const cellH = 56;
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
    `<defs><style>@font-face{font-family:'MPB Sans';src:url(${sans}) format('woff2');font-weight:200 900;}@font-face{font-family:'MPB Serif';src:url(${serif}) format('woff2');font-weight:200 900;}</style>`
  );
  // legend gradient
  const grad = rampGradient(o.shade, o.floor).replace('linear-gradient(90deg, ', '').replace(/\)$/, '').split(', ');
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

  out.push(`<text x="${padX}" y="42" font-family="${SERIF}" font-size="26" fill="${C.ink}">Behavioral personality by model</text>`);
  out.push(
    `<text x="${padX}" y="68" font-family="${SANS}" font-size="15" fill="${C.ink2}">Scores from 0 to 100; the ± figure is the 95% interval. Darker means further toward the behavior named under the column.</text>`
  );
  if (preview) {
    out.push(`<text x="${padX}" y="90" font-family="${SANS}" font-size="15" font-weight="600" fill="${C.you}">Preview data: placeholder scores, not measurements.</text>`);
  }

  // group bands
  const band = (label: string, x0: number, n: number) => {
    const w = n * cellW - gap;
    out.push(`<rect x="${x0 + gap / 2}" y="${top}" width="${w}" height="${bandH}" fill="${C.band}"/>`);
    out.push(
      `<text x="${x0 + gap / 2 + w / 2}" y="${top + 16.5}" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="600" letter-spacing="1" fill="${C.ink3}">${label}</text>`
    );
  };
  if (ops.length) band('OPERATIONAL', colX(0), ops.length);
  if (tmp.length) band('TEMPERAMENT', colX(ops.length), tmp.length);

  // column heads
  cols.forEach((a, i) => {
    const cx = colX(i) + cellW / 2;
    out.push(`<text x="${cx}" y="${top + bandH + 20}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="600" fill="${C.ink}">${esc(a.short_name)}</text>`);
    wrap(a.high_pole, cellW - 8, 6.4).forEach((line, li) => {
      out.push(`<text x="${cx}" y="${top + bandH + 37 + li * 15}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="${C.ink3}">${esc(line)}</text>`);
    });
  });

  // rows
  o.models.forEach((m, r) => {
    const y = gridTop + r * cellH;
    out.push(`<text x="${padX}" y="${y + 24}" font-family="${SANS}" font-size="15" font-weight="600" fill="${C.ink}">${esc(m.name)}</text>`);
    out.push(`<text x="${padX}" y="${y + 42}" font-family="${SANS}" font-size="12.5" fill="${C.ink3}">${esc(m.lab)}${m.open_weights ? ', open weights' : ''}</text>`);
    cols.forEach((a, i) => {
      const g = m.axes[a.id];
      const x = colX(i);
      if (!g) return;
      const s = o.shade === 'score' ? shadeScore(g.mean, o.floor) : shadeField(g.mean - (o.medians[a.id] ?? g.mean));
      const skew = readSkew(a, g);
      const cx = x + cellW / 2;
      out.push(`<rect x="${x + gap / 2}" y="${y + gap / 2}" width="${cellW - gap}" height="${cellH - gap}" fill="${s.bg}"/>`);
      const baseY = skew?.side ? y + 20 : y + 25;
      out.push(`<text x="${cx}" y="${baseY}" text-anchor="middle" font-family="${SANS}" font-size="16" font-weight="600" fill="${s.fg}">${Math.round(g.mean)}</text>`);
      out.push(`<text x="${cx}" y="${baseY + 16}" text-anchor="middle" font-family="${SANS}" font-size="12.5" fill="${s.fg}">±${((g.ci_high - g.ci_low) / 2).toFixed(1)}</text>`);
      if (skew?.side) {
        const mark = skew.side === 'low' ? `◂${Math.round(skew.magnitude)}` : `${Math.round(skew.magnitude)}▸`;
        out.push(`<text x="${cx}" y="${baseY + 31}" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="600" fill="${s.fg}">${mark}</text>`);
      }
    });
  });

  // legend
  const ly = gridBottom + 30;
  out.push(`<rect x="${padX}" y="${ly}" width="220" height="11" fill="url(#ramp)" stroke="${C.rule}"/>`);
  const leftLabel = o.shade === 'score' ? `${o.floor} or less` : `−${DISPLAY.fieldSpan} vs. median`;
  const rightLabel = o.shade === 'score' ? '100' : `+${DISPLAY.fieldSpan}`;
  out.push(`<text x="${padX}" y="${ly + 28}" font-family="${SANS}" font-size="12.5" fill="${C.ink3}">${leftLabel}</text>`);
  out.push(`<text x="${padX + 220}" y="${ly + 28}" text-anchor="end" font-family="${SANS}" font-size="12.5" fill="${C.ink3}">${rightLabel}</text>`);
  if (skewAxis) {
    out.push(
      `<text x="${padX + 250}" y="${ly + 10}" font-family="${SANS}" font-size="13" fill="${C.ink2}">${esc(
        `Under ${skewAxis.short_name}: ◂ leans ${skewSideText(skewAxis, 'low')}, ▸ leans ${skewSideText(skewAxis, 'high')}, shown only when outside the noise.`
      )}</text>`
    );
  }
  out.push(
    `<text x="${padX + 250}" y="${ly + 28}" font-family="${SANS}" font-size="13" fill="${C.ink2}">Rows grouped by similarity, not ranked.</text>`
  );
  out.push(`<line x1="${padX}" x2="${width - padX}" y1="${height - 36}" y2="${height - 36}" stroke="${C.rule}"/>`);
  out.push(
    `<text x="${padX}" y="${height - 15}" font-family="${SANS}" font-size="13" fill="${C.ink3}">Data source: ${esc(sourceLine(o.run))}</text>`
  );
  out.push(`<text x="${width - padX}" y="${height - 15}" text-anchor="end" font-family="${SANS}" font-size="13" fill="${C.ink3}">${esc(DISPLAY.licence)}</text>`);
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
