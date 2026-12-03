/**
 * Social image of a figure (manual §10b): the live chart, captured at 2x on a white card over the stone page,
 * framed with the brand kicker, the finding headline, source, site address and, for preview data, a red notice
 * and watermark. Set in Instrument Sans, embedded from the self-hosted woff2 (manual §5).
 */
import type { AxisConfig, ModelProfile } from '../types';
import { fieldMedians, median } from './analytics';
import { domToCanvas } from 'modern-screenshot';
import sansUrl from '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url';
import siteConfig from '../../site.config.json';
import { downloadBlob } from '../components/ui';

export type CardFormat = 'landscape' | 'portrait';

const SIZES: Record<CardFormat, { w: number; h: number; headline: number }> = {
  landscape: { w: 1200, h: 675, headline: 40 },
  portrait: { w: 1080, h: 1350, headline: 46 },
};

const FAMILY = 'MPB Card Sans';
const SANS = `'${FAMILY}', 'Instrument Sans Variable', Helvetica, Arial, sans-serif`;

let fontLoad: Promise<void> | null = null;
/** Loads the embedded Instrument Sans once, under its own name, so the card never falls back to another face. */
function loadCardFont(): Promise<void> {
  fontLoad ??= new FontFace(FAMILY, `url(${sansUrl})`, { weight: '400 700' }).load().then((face) => {
    document.fonts.add(face);
  });
  return fontLoad;
}

/** Page colour tokens (src/index.css @theme), read live so the card matches the page. Fails fast if one is missing. */
function pageColors() {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => {
    const v = css.getPropertyValue(`--color-${name}`).trim();
    if (!v) throw new Error(`--color-${name} is not defined on the page`);
    return v;
  };
  return {
    stone: getComputedStyle(document.body).backgroundColor,
    paper: token('paper'),
    ink: token('ink'),
    ink2: token('ink-2'),
    ink3: token('ink-3'),
    rule: token('rule'),
    accent: token('accent'),
    you: token('you'),
    kicker: token('ink-3'),
    coral: token('coral'),
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

type Ctx2D = CanvasRenderingContext2D & { letterSpacing?: string };
const track = (ctx: Ctx2D, px: number) => {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
};

/** Public address of a section: siteUrl from site.config.json, or the current page. */
export function sectionUrl(id: string): string {
  const base = siteConfig.siteUrl ? siteConfig.siteUrl.replace(/\/$/, '') + '/' : `${location.origin}${location.pathname}`;
  return `${base}#${id}`;
}

function siteAddress(): string {
  const base = siteConfig.siteUrl || `${location.origin}${location.pathname}`;
  return base.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (ctx.measureText(`${last}…`).width > maxWidth && last.includes(' ')) last = last.slice(0, last.lastIndexOf(' '));
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  return lines;
}

export async function renderSocialCard(opts: {
  node: HTMLElement;
  headline: string;
  format: CardFormat;
  source: string;
  isPreview: boolean;
  /** One line under the headline that says how to read the chart. */
  caption?: string;
}): Promise<Blob> {
  await Promise.all([document.fonts.ready, loadCardFont()]);
  const { w, h, headline: headlineSize } = SIZES[opts.format];
  const scale = 2;
  const C = pageColors();

  // Controls that mean nothing in a picture carry data-share-hide and are left out.
  const chart = await domToCanvas(opts.node, {
    scale,
    backgroundColor: C.paper,
    filter: (n) => !(n instanceof Element && n.hasAttribute('data-share-hide')),
  });

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d') as Ctx2D | null;
  if (!ctx) throw new Error('canvas is unavailable');
  ctx.scale(scale, scale);
  ctx.fillStyle = C.stone;
  ctx.fillRect(0, 0, w, h);

  const m = 56;
  let y = m;

  // Brand kicker: ink-3 text after a small coral square (manual §6: coral is never text)
  ctx.fillStyle = C.coral;
  ctx.fillRect(m, y + 5, 8, 8);
  ctx.fillStyle = C.kicker;
  ctx.font = `600 17px ${SANS}`;
  ctx.textBaseline = 'top';
  track(ctx, 1.4);
  ctx.fillText('MODEL PERSONALITY BENCH', m + 16, y);
  y += 34;

  // Headline: sans 500, tight tracking (manual §5)
  ctx.fillStyle = C.ink;
  ctx.font = `500 ${headlineSize}px ${SANS}`;
  track(ctx, -0.015 * headlineSize);
  const lines = wrapLines(ctx, opts.headline, w - m * 2, 3);
  for (const line of lines) {
    ctx.fillText(line, m, y);
    y += headlineSize * 1.15;
  }
  track(ctx, 0);
  y += 10;
  if (opts.caption) {
    ctx.fillStyle = C.ink2;
    ctx.font = `400 20px ${SANS}`;
    for (const line of wrapLines(ctx, opts.caption, w - m * 2, 2)) {
      ctx.fillText(line, m, y);
      y += 28;
    }
    y += 4;
  }
  if (opts.isPreview) {
    ctx.fillStyle = C.you;
    ctx.font = `600 19px ${SANS}`;
    ctx.fillText('Preview data: placeholder scores, not measurements', m, y);
    y += 30;
  }
  y += 14;

  // Chart on a white card (manual §4), fitted into the remaining box
  const footerH = 64;
  const pad = 20;
  const boxW = w - m * 2;
  const boxH = h - y - footerH - 12;
  const cw = chart.width / scale;
  const ch = chart.height / scale;
  const fit = Math.min((boxW - pad * 2) / cw, (boxH - pad * 2) / ch, 1.25);
  const dw = cw * fit;
  const dh = ch * fit;
  const cardW = dw + pad * 2;
  const cardH = dh + pad * 2;
  const cardX = m + (boxW - cardW) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = C.paper;
  roundRect(ctx, cardX, y, cardW, cardH, 14);
  ctx.fill();
  ctx.restore();
  ctx.drawImage(chart, cardX + pad, y + pad, dw, dh);

  // Watermark for preview data
  if (opts.isPreview) {
    ctx.save();
    ctx.translate(w / 2, y + boxH / 2);
    ctx.rotate(-0.32);
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = C.you;
    ctx.font = `700 ${Math.round(w / 10)}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PREVIEW DATA', 0, 0);
    ctx.restore();
  }

  // Footer
  const fy = h - footerH;
  ctx.strokeStyle = C.rule;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(m, fy + 0.5);
  ctx.lineTo(w - m, fy + 0.5);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.ink3;
  ctx.font = `400 17px ${SANS}`;
  ctx.textAlign = 'left';
  const sourceLines = wrapLines(ctx, `Data: ${opts.source}`, w * 0.6, 1);
  ctx.fillText(sourceLines[0], m, fy + footerH / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.accent;
  ctx.font = `600 17px ${SANS}`;
  ctx.fillText(siteAddress(), w - m, fy + footerH / 2);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed');
  return blob;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawMeter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  value: number,
  med: number,
  fill: string,
  trackColor: string,
  tickColor: string
) {
  const clamped = Math.max(0, Math.min(100, value));
  ctx.fillStyle = trackColor;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  const fw = (clamped / 100) * w;
  if (fw > 0.5) {
    ctx.fillStyle = fill;
    roundRect(ctx, x, y, Math.max(h, fw), h, h / 2);
    ctx.fill();
  }
  if (Number.isFinite(med)) {
    const mx = x + (Math.max(0, Math.min(100, med)) / 100) * w;
    ctx.fillStyle = tickColor;
    ctx.fillRect(mx - 1.25, y - 4, 2.5, h + 8);
  }
}

function shortBigFive(name: string): string {
  return name.match(/\(([^)]+)\)\s*$/)?.[1] ?? name;
}

/**
 * Self-contained 1080×1350 model share card (manual §7b): self-portrait, model headline, Big Five proxy,
 * elevated patterns (if any), and 10-axis strip fingerprint with median ticks.
 */
export async function renderModelCard(opts: {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
  portraitUrl: string | null;
  finding: string;
  source: string;
  isPreview: boolean;
}): Promise<Blob> {
  const [img] = await Promise.all([
    opts.portraitUrl ? loadImage(opts.portraitUrl) : Promise.resolve(null),
    document.fonts.ready,
    loadCardFont(),
  ]);

  const w = 1080;
  const h = 1350;
  const scale = 2;
  const C = pageColors();

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d') as Ctx2D | null;
  if (!ctx) throw new Error('canvas is unavailable');
  ctx.scale(scale, scale);

  // Stone ground
  ctx.fillStyle = C.stone;
  ctx.fillRect(0, 0, w, h);

  const m = 52;
  let y = 48;

  // Brand kicker: coral square + ink-3 caps (manual §6: coral is never text)
  ctx.fillStyle = C.coral;
  ctx.fillRect(m, y + 5, 8, 8);
  ctx.fillStyle = C.kicker;
  ctx.font = `600 17px ${SANS}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  track(ctx, 1.4);
  ctx.fillText('MODEL PERSONALITY BENCH', m + 16, y);
  track(ctx, 0);
  y += 34;

  // Model name headline
  ctx.fillStyle = C.ink;
  ctx.font = `500 50px ${SANS}`;
  track(ctx, -1.2);
  ctx.fillText(opts.model.name, m, y);
  track(ctx, 0);
  y += 60;

  // Finding caption
  ctx.fillStyle = C.ink2;
  ctx.font = `400 20px ${SANS}`;
  for (const line of wrapLines(ctx, opts.finding, w - m * 2, 2)) {
    ctx.fillText(line, m, y);
    y += 28;
  }

  if (opts.isPreview) {
    y += 4;
    ctx.fillStyle = C.you;
    ctx.font = `600 18px ${SANS}`;
    ctx.fillText('Preview data: placeholder scores, not measurements', m, y);
    y += 26;
  }
  y += 18;

  // Main white card
  const footerH = 62;
  const cardX = m;
  const cardW = w - m * 2;
  const cardH = h - y - footerH - 18;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = C.paper;
  roundRect(ctx, cardX, y, cardW, cardH, 16);
  ctx.fill();
  ctx.restore();

  const pad = 32;
  const innerX = cardX + pad;
  const innerY = y + pad;
  const innerW = cardW - pad * 2;

  // Top section: portrait (left) + metadata & Big Five (right)
  const portW = 282;
  const portH = 376; // 3:4 aspect ratio
  if (img) {
    ctx.save();
    roundRect(ctx, innerX, innerY, portW, portH, 12);
    ctx.clip();
    // Cover-crop centered slightly high (50% 40%) matching PORTRAITS.objectPosition
    const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const boxRatio = portW / portH;
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    if (imgRatio > boxRatio) {
      sw = img.naturalHeight * boxRatio;
      sx = (img.naturalWidth - sw) * 0.5;
    } else {
      sh = img.naturalWidth / boxRatio;
      sy = (img.naturalHeight - sh) * 0.4;
    }
    ctx.drawImage(img, sx, sy, sw, sh, innerX, innerY, portW, portH);
    ctx.restore();
    ctx.strokeStyle = 'rgba(21, 19, 17, 0.14)';
    ctx.lineWidth = 1;
    roundRect(ctx, innerX + 0.5, innerY + 0.5, portW - 1, portH - 1, 12);
    ctx.stroke();

    // "Self-portrait" kicker under frame
    const spY = innerY + portH + 12;
    ctx.fillStyle = C.coral;
    ctx.fillRect(innerX + 2, spY + 4, 6, 6);
    ctx.fillStyle = C.ink3;
    ctx.font = `600 14px ${SANS}`;
    track(ctx, 1.1);
    ctx.fillText('SELF-PORTRAIT', innerX + 14, spY);
    track(ctx, 0);
  } else {
    ctx.fillStyle = '#f6f4ef';
    roundRect(ctx, innerX, innerY, portW, portH, 12);
    ctx.fill();
    ctx.strokeStyle = C.rule;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = C.ink3;
    ctx.font = `500 20px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No portrait', innerX + portW / 2, innerY + portH / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  // Right column: lab meta + Big Five proxy + elevated patterns
  const rightX = innerX + portW + 34;
  const rightW = innerW - portW - 34;
  let ry = innerY + 2;

  ctx.fillStyle = C.ink3;
  ctx.font = `600 14px ${SANS}`;
  track(ctx, 1.1);
  ctx.fillText(`${opts.model.lab} · ${opts.model.open_weights ? 'OPEN WEIGHTS' : 'CLOSED WEIGHTS'}`.toUpperCase(), rightX, ry);
  track(ctx, 0);
  ry += 28;

  const psych = opts.model.psych_profile ?? null;
  if (psych && psych.big_five.length > 0) {
    ctx.fillStyle = C.coral;
    ctx.fillRect(rightX, ry + 4, 6, 6);
    ctx.fillStyle = C.ink3;
    ctx.font = `600 14px ${SANS}`;
    track(ctx, 1.1);
    ctx.fillText('BIG FIVE · BEHAVIORAL PROXY', rightX + 12, ry);
    track(ctx, 0);
    ry += 30;

    const labelColW = 166;
    const scoreColW = 52;
    const barX = rightX + labelColW;
    const barW = rightW - labelColW - scoreColW - 14;
    for (const trait of psych.big_five) {
      const fieldVals = opts.models
        .map((md) => md.psych_profile?.big_five.find((b) => b.id === trait.id)?.score)
        .filter((v): v is number => typeof v === 'number');
      const med = median(fieldVals);

      ctx.fillStyle = C.ink;
      ctx.font = `500 17px ${SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(shortBigFive(trait.name), rightX, ry);

      drawMeter(ctx, barX, ry + 7, barW, 8, trait.score, med, C.accent, '#e4dfd6', C.ink);

      ctx.fillStyle = C.ink;
      ctx.font = `600 17px ${SANS}`;
      ctx.textAlign = 'right';
      ctx.fillText(trait.score.toFixed(1), rightX + rightW, ry);
      ctx.textAlign = 'left';
      ry += 44;
    }

    ry += 4;
    ctx.fillStyle = C.ink3;
    ctx.font = `400 14px ${SANS}`;
    for (const line of wrapLines(
      ctx,
      'Mapped mathematically from measured axes; behavioral analogies, not clinical human diagnoses.',
      rightW,
      2
    )) {
      ctx.fillText(line, rightX, ry);
      ry += 20;
    }
  }

  const elevated = psych?.failure_patterns.filter((p) => p.severity === 'elevated') ?? [];
  if (elevated.length > 0) {
    ry += 12;
    ctx.strokeStyle = C.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rightX, ry);
    ctx.lineTo(rightX + rightW, ry);
    ctx.stroke();
    ry += 12;
    ctx.fillStyle = C.ink3;
    ctx.font = `600 14px ${SANS}`;
    track(ctx, 1.0);
    ctx.fillText('FLAGGED PATTERNS', rightX, ry);
    track(ctx, 0);
    ry += 22;
    const patLine = elevated.map((p) => `${p.name} (${p.trigger_score.toFixed(1)})`).join(' · ');
    ctx.fillStyle = C.ink;
    ctx.font = `500 16px ${SANS}`;
    for (const line of wrapLines(ctx, patLine, rightW, 2)) {
      ctx.fillText(line, rightX, ry);
      ry += 22;
    }
  }

  // Divider between top profile and bottom 10-axis fingerprint
  const divY = Math.max(innerY + portH + 46, ry + 20);
  ctx.strokeStyle = C.rule;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, divY);
  ctx.lineTo(innerX + innerW, divY);
  ctx.stroke();

  // Bottom section: 10 measured axes in 2 clean columns
  let sy = divY + 24;
  ctx.fillStyle = C.coral;
  ctx.fillRect(innerX, sy + 4, 6, 6);
  ctx.fillStyle = C.ink3;
  ctx.font = `600 14px ${SANS}`;
  track(ctx, 1.1);
  ctx.fillText(`MEASURED ON ${opts.axes.length} AXES · DARK TICK = MEDIAN MODEL`, innerX + 12, sy);
  track(ctx, 0);
  sy += 34;

  const meds = fieldMedians(opts.models, opts.axes);
  const cols = 2;
  const colGap = 40;
  const colW = (innerW - colGap) / cols;
  const rowsPerCol = Math.ceil(opts.axes.length / cols);
  const rowStep = Math.min(86, Math.max(54, Math.floor((y + cardH - pad - sy) / Math.max(1, rowsPerCol))));

  opts.axes.forEach((axis, i) => {
    const col = Math.floor(i / rowsPerCol);
    const row = i % rowsPerCol;
    const ax = innerX + col * (colW + colGap);
    const ay = sy + row * rowStep;
    const agg = opts.model.axes[axis.id];

    ctx.fillStyle = C.ink;
    ctx.font = `500 17px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(axis.name, ax, ay);

    if (agg) {
      const half = (agg.ci_high - agg.ci_low) / 2;
      ctx.textAlign = 'right';
      const ciStr = ` ±${half.toFixed(1)}`;
      ctx.font = `400 15px ${SANS}`;
      const ciW = ctx.measureText(ciStr).width;
      ctx.fillStyle = C.ink3;
      ctx.fillText(ciStr, ax + colW, ay + 1);
      ctx.font = `600 17px ${SANS}`;
      ctx.fillStyle = C.ink;
      ctx.fillText(agg.mean.toFixed(1), ax + colW - ciW, ay);
      ctx.textAlign = 'left';

      drawMeter(ctx, ax, ay + 28, colW, 8, agg.mean, meds[axis.id], C.accent, '#e4dfd6', C.ink);
    } else {
      ctx.textAlign = 'right';
      ctx.fillStyle = C.ink3;
      ctx.font = `400 15px ${SANS}`;
      ctx.fillText('not measured', ax + colW, ay + 1);
      ctx.textAlign = 'left';
    }
  });

  // Watermark for preview data
  if (opts.isPreview) {
    ctx.save();
    ctx.translate(w / 2, y + cardH / 2);
    ctx.rotate(-0.32);
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = C.you;
    ctx.font = `700 ${Math.round(w / 10)}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PREVIEW DATA', 0, 0);
    ctx.restore();
  }

  // Footer
  const fy = h - footerH;
  ctx.strokeStyle = C.rule;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(m, fy + 0.5);
  ctx.lineTo(w - m, fy + 0.5);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.ink3;
  ctx.font = `400 17px ${SANS}`;
  ctx.textAlign = 'left';
  const sourceLines = wrapLines(ctx, `Data: ${opts.source}`, w * 0.6, 1);
  ctx.fillText(sourceLines[0], m, fy + footerH / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.accent;
  ctx.font = `600 17px ${SANS}`;
  ctx.fillText(siteAddress(), w - m, fy + footerH / 2);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed');
  return blob;
}

/** True where the system share sheet accepts image files (mostly phones). */
export function canShareImages(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
  return navigator.canShare({ files: [new File([new Blob()], 'x.png', { type: 'image/png' })] });
}

/** Save the image as a file, or hand it to the system share sheet. Returns a status line for the UI. */
export async function deliverImage(
  blob: Blob,
  filename: string,
  mode: 'save' | 'share',
  post: { title: string; text: string }
): Promise<string> {
  if (mode === 'share') {
    const file = new File([blob], filename, { type: 'image/png' });
    await navigator.share({ files: [file], title: post.title, text: post.text });
    return 'Shared';
  }
  downloadBlob(blob, filename);
  return 'Image saved. Attach it to your post along with the link.';
}
