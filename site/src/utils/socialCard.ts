/**
 * Social image of a figure (manual §10b): the live chart, captured at 2x on a white card over the stone page,
 * framed with the brand kicker, the finding headline, source, site address and, for preview data, a red notice
 * and watermark. Set in Instrument Sans, embedded from the self-hosted woff2 (manual §5).
 */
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
