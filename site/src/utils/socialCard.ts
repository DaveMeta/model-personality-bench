/**
 * Social image of a figure (manual §10b): the live chart, captured at 2x, framed with the finding headline,
 * source, site address and, for preview data, a red notice and watermark.
 */
import { domToCanvas } from 'modern-screenshot';
import siteConfig from '../../site.config.json';
import { DISPLAY } from '../config';
import { downloadBlob } from '../components/ui';

export type CardFormat = 'landscape' | 'portrait';

const SIZES: Record<CardFormat, { w: number; h: number; headline: number }> = {
  landscape: { w: 1200, h: 675, headline: 40 },
  portrait: { w: 1080, h: 1350, headline: 46 },
};

const SERIF = "'Source Serif 4 Variable', Georgia, serif";
const SANS = "'Source Sans 3 Variable', Helvetica, Arial, sans-serif";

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
  await document.fonts.ready;
  const { w, h, headline: headlineSize } = SIZES[opts.format];
  const scale = 2;
  const C = DISPLAY.colors;

  // Controls that mean nothing in a picture carry data-share-hide and are left out.
  const chart = await domToCanvas(opts.node, {
    scale,
    backgroundColor: C.paper,
    filter: (n) => !(n instanceof Element && n.hasAttribute('data-share-hide')),
  });

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas is unavailable');
  ctx.scale(scale, scale);
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, w, h);

  const m = 56;
  let y = m;

  // Kicker
  ctx.fillStyle = C.ink3;
  ctx.font = `600 17px ${SANS}`;
  ctx.textBaseline = 'top';
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '2px';
  ctx.fillText('MODEL PERSONALITY BENCH', m, y);
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  y += 34;

  // Headline
  ctx.fillStyle = C.ink;
  ctx.font = `400 ${headlineSize}px ${SERIF}`;
  const lines = wrapLines(ctx, opts.headline, w - m * 2, 3);
  for (const line of lines) {
    ctx.fillText(line, m, y);
    y += headlineSize * 1.18;
  }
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

  // Chart, fitted into the remaining box
  const footerH = 64;
  const boxW = w - m * 2;
  const boxH = h - y - footerH - 12;
  const cw = chart.width / scale;
  const ch = chart.height / scale;
  const fit = Math.min(boxW / cw, boxH / ch, 1.25);
  const dw = cw * fit;
  const dh = ch * fit;
  ctx.drawImage(chart, m + (boxW - dw) / 2, y, dw, dh);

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
