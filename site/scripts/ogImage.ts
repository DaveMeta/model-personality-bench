/**
 * Build-time link-preview image (manual §10b): a 1200×630 PNG drawn from leaderboard.json, so new data gets a
 * new preview with no code edit. Rendered with resvg and the static Instrument Sans TTFs in scripts/fonts
 * (SIL OFL, see LICENSE-instrument-sans-OFL.txt). Page colours are read from the @theme tokens in src/index.css.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import type { LeaderboardPayload } from '../src/types';
import { clusterOrderModels, rampFloor, shadeScore } from '../src/utils/analytics';
import { heatmapFinding } from '../src/utils/findings';

const W = 1200;
const H = 630;
const FAMILY = 'Instrument Sans';
const FONT_FILES = ['InstrumentSans-Regular.ttf', 'InstrumentSans-Medium.ttf', 'InstrumentSans-SemiBold.ttf', 'InstrumentSans-Bold.ttf'];
const THEME_CSS = fileURLToPath(new URL('../src/index.css', import.meta.url));

export function pageTitle(data: LeaderboardPayload): string {
  return `The personalities of ${data.models.length} leading AI models, charted`;
}

export function pageDescription(data: LeaderboardPayload): string {
  const tasks = data.run_metadata ? `${data.run_metadata.probes_total} real tasks` : 'real tasks';
  return `How ${data.models.length} leading AI models actually think and behave on ${tasks}: from warm brainstormers to anxious auditors. Every score links to the transcripts behind it.`;
}

function esc(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** The --color-* tokens of the @theme block in src/index.css. Fails fast when one the image needs is missing. */
function themeColors(): Record<'stone' | 'paper' | 'coral' | 'ink' | 'ink-2' | 'ink-3' | 'rule' | 'accent' | 'you', string> {
  const css = readFileSync(THEME_CSS, 'utf8');
  const block = css.match(/@theme\s*\{([\s\S]*?)\n\}/)?.[1];
  if (!block) throw new Error(`[mpb] no @theme block in ${THEME_CSS}`);
  const tokens = new Map([...block.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)].map((m) => [m[1], m[2]]));
  const need = ['stone', 'paper', 'coral', 'ink', 'ink-2', 'ink-3', 'rule', 'accent', 'you'] as const;
  const out = {} as Record<(typeof need)[number], string>;
  for (const k of need) {
    const v = tokens.get(k);
    if (!v) throw new Error(`[mpb] --color-${k} missing from the @theme block in ${THEME_CSS}`);
    out[k] = v;
  }
  return out;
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
  const C = themeColors();
  const kickerColor = C['ink-3'];
  const preview = Boolean(data.is_preview_fixture);
  const floor = rampFloor(data.models);
  const ops = data.axes.filter((a) => a.layer === 'operational');
  const tmp = data.axes.filter((a) => a.layer !== 'operational');
  const cols = [...ops, ...tmp];
  const rows = clusterOrderModels(data.models, cols.map((a) => a.id));

  const m = 56;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  out.push(
    '<defs><filter id="card" x="-10%" y="-10%" width="120%" height="125%">' +
      '<feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity="0.06"/>' +
      '<feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000" flood-opacity="0.08"/>' +
      '</filter></defs>'
  );
  out.push(`<rect width="100%" height="100%" fill="${C.stone}"/>`);

  // Left column: brand kicker, title, finding
  out.push(
    `<rect x="${m}" y="${m + 1}" width="9" height="9" fill="${C.coral}"/>`,
    `<text x="${m + 17}" y="${m + 14}" font-family="${FAMILY}" font-weight="600" font-size="18" letter-spacing="1.6" fill="${kickerColor}">MODEL PERSONALITY BENCH</text>`
  );
  const leftW = 560;
  let y = m + 76;
  for (const line of wrap(pageTitle(data), 52, leftW, 0.53, 3)) {
    out.push(
      `<text x="${m}" y="${y}" font-family="${FAMILY}" font-weight="500" font-size="52" letter-spacing="-1.8" fill="${C.ink}">${esc(line)}</text>`
    );
    y += 56;
  }
  y += 18;
  for (const line of wrap(heatmapFinding(data.models, data.axes), 23, leftW, 0.5, 4)) {
    out.push(`<text x="${m}" y="${y}" font-family="${FAMILY}" font-size="23" fill="${C['ink-2']}">${esc(line)}</text>`);
    y += 32;
  }
  if (preview) {
    out.push(
      `<text x="${m}" y="${H - m - 44}" font-family="${FAMILY}" font-weight="600" font-size="20" fill="${C.you}">Preview data: placeholder scores, not measurements</text>`
    );
  }
  out.push(`<text x="${m}" y="${H - m}" font-family="${FAMILY}" font-weight="600" font-size="20" fill="${C.accent}">${esc(siteAddress)}</text>`);

  // Right column: a white card holding the heatmap as a pattern (one cell per model and measure)
  const cardX = 664;
  const cardY = m - 8;
  const cardW = W - m - cardX + 8;
  const cardH = H - m * 2 + 16;
  out.push(`<rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="14" fill="${C.paper}" filter="url(#card)"/>`);
  const pad = 24;
  const gx = cardX + pad;
  const gw = cardW - pad * 2;
  const gap = 3;
  const groupGap = ops.length && tmp.length ? 10 : 0;
  const cw = (gw - groupGap - gap * (cols.length - 1)) / cols.length;
  const gyTop = cardY + pad;
  const gh = cardH - pad * 2 - 34;
  const ch = (gh - gap * (rows.length - 1)) / rows.length;
  rows.forEach((model, r) => {
    cols.forEach((axis, c) => {
      const agg = model.axes[axis.id];
      if (!agg) return;
      const x = gx + c * (cw + gap) + (c >= ops.length ? groupGap : 0);
      const yy = gyTop + r * (ch + gap);
      out.push(
        `<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" rx="2" fill="${shadeScore(agg.mean, floor).bg}"/>`
      );
    });
  });
  out.push(
    `<text x="${gx}" y="${gyTop + gh + 28}" font-family="${FAMILY}" font-size="17" fill="${C['ink-3']}">${rows.length} models × ${cols.length} measures. Darker = more of the behavior.</text>`
  );

  if (preview) {
    out.push(
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-family="${FAMILY}" font-weight="700" font-size="110" fill="${C.you}" fill-opacity="0.07" transform="rotate(-16 ${W / 2} ${H / 2})">PREVIEW DATA</text>`
    );
  }
  out.push('</svg>');

  const resvg = new Resvg(out.join('\n'), {
    fitTo: { mode: 'width', value: W },
    font: {
      loadSystemFonts: false,
      fontFiles: FONT_FILES.map((f) => resolve(fontDir, f)),
      defaultFontFamily: FAMILY,
    },
  });
  return resvg.render().asPng();
}

export function readPayload(path: string): LeaderboardPayload {
  return JSON.parse(readFileSync(path, 'utf8')) as LeaderboardPayload;
}
