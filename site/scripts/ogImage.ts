/**
 * Build-time link-preview image (manual §10b): a 1200×630 PNG drawn from leaderboard.json, so new data gets a
 * new preview with no code edit. Rendered with resvg and the TTF copies of the site's fonts in scripts/fonts.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import type { LeaderboardPayload } from '../src/types';
import { clusterOrderModels, rampFloor, shadeScore } from '../src/utils/analytics';
import { heatmapFinding } from '../src/utils/findings';
import { DISPLAY } from '../src/config';

const W = 1200;
const H = 630;

export function pageTitle(data: LeaderboardPayload): string {
  return `The personalities of ${data.models.length} leading AI models, charted`;
}

export function pageDescription(data: LeaderboardPayload): string {
  const tasks = data.run_metadata ? `${data.run_metadata.probes_total} real tasks` : 'real tasks';
  return `${data.axes.length} behaviors, from instruction-following to pushback and political even-handedness, measured from ${tasks}. Every score links to the transcripts behind it.`;
}

function esc(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Greedy wrap using an average glyph width (em fraction) for the face. */
function wrap(text: string, size: number, maxWidth: number, em: number, maxLines: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length * size * em <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

export function buildOgPng(data: LeaderboardPayload, siteAddress: string, fontDir: string): Buffer {
  const C = DISPLAY.colors;
  const preview = Boolean(data.is_preview_fixture);
  const floor = rampFloor(data.models);
  const ops = data.axes.filter((a) => a.layer === 'operational');
  const tmp = data.axes.filter((a) => a.layer !== 'operational');
  const cols = [...ops, ...tmp];
  const rows = clusterOrderModels(data.models, cols.map((a) => a.id));

  const m = 56;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  out.push(`<rect width="100%" height="100%" fill="${C.paper}"/>`);

  // Left column: kicker, title, finding
  out.push(
    `<text x="${m}" y="${m + 14}" font-family="Source Sans 3" font-weight="600" font-size="17" letter-spacing="2" fill="${C.ink3}">MODEL PERSONALITY BENCH</text>`
  );
  const leftW = 560;
  let y = m + 74;
  for (const line of wrap(pageTitle(data), 50, leftW, 0.46, 3)) {
    out.push(`<text x="${m}" y="${y}" font-family="Source Serif 4" font-size="50" fill="${C.ink}">${esc(line)}</text>`);
    y += 60;
  }
  y += 14;
  for (const line of wrap(heatmapFinding(data.models, data.axes), 23, leftW, 0.5, 4)) {
    out.push(`<text x="${m}" y="${y}" font-family="Source Sans 3" font-size="23" fill="${C.ink2}">${esc(line)}</text>`);
    y += 32;
  }
  if (preview) {
    out.push(
      `<text x="${m}" y="${H - m - 44}" font-family="Source Sans 3" font-weight="600" font-size="20" fill="${C.you}">Preview data: placeholder scores, not measurements</text>`
    );
  }
  out.push(`<text x="${m}" y="${H - m}" font-family="Source Sans 3" font-weight="600" font-size="20" fill="${C.accent}">${esc(siteAddress)}</text>`);

  // Right column: the heatmap as a pattern (one cell per model and measure)
  const gx = 690;
  const gw = W - m - gx;
  const gap = 3;
  const groupGap = ops.length && tmp.length ? 10 : 0;
  const cw = (gw - groupGap - gap * (cols.length - 1)) / cols.length;
  const gyTop = m + 8;
  const gh = H - m * 2 - 40;
  const ch = (gh - gap * (rows.length - 1)) / rows.length;
  rows.forEach((model, r) => {
    cols.forEach((axis, c) => {
      const agg = model.axes[axis.id];
      if (!agg) return;
      const x = gx + c * (cw + gap) + (c >= ops.length ? groupGap : 0);
      const yy = gyTop + r * (ch + gap);
      out.push(`<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" fill="${shadeScore(agg.mean, floor).bg}"/>`);
    });
  });
  out.push(
    `<text x="${gx}" y="${gyTop + gh + 30}" font-family="Source Sans 3" font-size="17" fill="${C.ink3}">${rows.length} models × ${cols.length} measures. Darker = more of the behavior.</text>`
  );

  if (preview) {
    out.push(
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-family="Source Sans 3" font-weight="600" font-size="110" fill="${C.you}" fill-opacity="0.07" transform="rotate(-16 ${W / 2} ${H / 2})">PREVIEW DATA</text>`
    );
  }
  out.push('</svg>');

  const resvg = new Resvg(out.join('\n'), {
    fitTo: { mode: 'width', value: W },
    font: {
      loadSystemFonts: false,
      fontFiles: ['SourceSans3-Regular.ttf', 'SourceSans3-Semibold.ttf', 'SourceSerif4-Regular.ttf'].map((f) => resolve(fontDir, f)),
      defaultFontFamily: 'Source Sans 3',
    },
  });
  return resvg.render().asPng();
}

export function readPayload(path: string): LeaderboardPayload {
  return JSON.parse(readFileSync(path, 'utf8')) as LeaderboardPayload;
}
