/**
 * Model self-portraits (SELF_PORTRAIT_SPEC.md). The manifest lives at public/portraits/manifest.json and is
 * optional: when it is missing, every model shows its placeholder and nothing else changes.
 *
 * Image sizes: `thumb/<basename>.webp` (480px wide) for avatars, tiles and the gallery, `md/<basename>.webp`
 * (1200px wide) for the model page, and the original file only for share cards.
 */
import { createContext, useContext } from 'react';
import type { ModelProfile } from '../types';

export const PORTRAITS = {
  /** Folder of the images and the manifest, relative to the app. */
  baseUrl: './portraits/',
  manifestFile: 'manifest.json',
  thumbDir: 'thumb/',
  mdDir: 'md/',
  derivativeExt: '.webp',
  /** Frame shape when the manifest doesn't give one. */
  defaultAspect: '3:4',
  /** Crop focal point: the images are whole illustrated scenes, so keep the centre, slightly high. */
  objectPosition: '50% 40%',
  /** Placeholder line per status (and for models the manifest doesn't list yet). */
  statusText: {
    pending: 'Portrait coming',
    model_declined: 'Model declined',
    render_declined: 'Render declined',
    withheld: 'Withheld',
  },
} as const;

export type PortraitStatus = 'rendered' | 'model_declined' | 'render_declined' | 'withheld';

/** One model's entry. Fields beyond these (prediction_id and the like) are allowed and ignored. */
export interface PortraitEntry {
  status: PortraitStatus;
  image?: string | null;
  model_prompt?: string | null;
  model_id_used?: string;
  withheld_reason?: string | null;
  [extra: string]: unknown;
}

export interface PortraitManifest {
  generator?: string;
  style_suffix?: string;
  seed?: number | null;
  size?: string;
  aspect_ratio?: string;
  asked_on?: string;
  prompt_template_version?: number;
  portraits: Record<string, PortraitEntry>;
  [extra: string]: unknown;
}

/** Model name in lower case with every run of non-alphanumerics turned into one hyphen ("claude-opus-5-5"). */
export function modelSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Fetch the manifest. A missing file means "no portraits yet" and resolves to null without an error. */
export async function loadPortraits(): Promise<PortraitManifest | null> {
  const res = await fetch(PORTRAITS.baseUrl + PORTRAITS.manifestFile, { cache: 'no-cache' });
  if (!res.ok) return null;
  const type = res.headers.get('content-type') ?? '';
  // A dev server answers unknown paths with index.html; that is "missing", not a broken manifest.
  if (!type.includes('json')) return null;
  const json = (await res.json()) as PortraitManifest;
  return json && typeof json.portraits === 'object' && json.portraits !== null ? json : null;
}

/** The loaded manifest, provided once in App. */
export const PortraitContext = createContext<PortraitManifest | null>(null);

export interface PortraitInfo {
  status: PortraitStatus;
  /** 480px webp, for avatars, tiles and the gallery. Null unless rendered. */
  thumb: string | null;
  /** 1200px webp, for the model page. Null unless rendered. */
  md: string | null;
  /** The original file, for share cards only. Null unless rendered. */
  full: string | null;
  /** The model's own reply to the portrait request, verbatim. */
  prompt: string | null;
}

function infoFrom(entry: PortraitEntry | undefined): PortraitInfo | null {
  if (!entry) return null;
  const rendered = entry.status === 'rendered' && typeof entry.image === 'string' && entry.image !== '';
  const file = rendered ? (entry.image as string) : null;
  const base = file ? file.replace(/\.[^./]+$/, '') : null;
  return {
    status: entry.status,
    thumb: base ? `${PORTRAITS.baseUrl}${PORTRAITS.thumbDir}${base}${PORTRAITS.derivativeExt}` : null,
    md: base ? `${PORTRAITS.baseUrl}${PORTRAITS.mdDir}${base}${PORTRAITS.derivativeExt}` : null,
    full: file ? `${PORTRAITS.baseUrl}${file}` : null,
    prompt: entry.model_prompt ?? null,
  };
}

/** A model's portrait by model_id, or null when the manifest doesn't list it (yet). */
export function usePortrait(modelId: string): PortraitInfo | null {
  const manifest = useContext(PortraitContext);
  return infoFrom(manifest?.portraits[modelId]);
}

export function useManifest(): PortraitManifest | null {
  return useContext(PortraitContext);
}

/** CSS aspect-ratio for frames, from the manifest ("3:4") or the default. */
export function frameAspect(manifest: PortraitManifest | null): string {
  const raw = manifest?.aspect_ratio ?? PORTRAITS.defaultAspect;
  const m = raw.match(/^(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)$/);
  return m ? `${m[1]} / ${m[2]}` : PORTRAITS.defaultAspect.replace(':', ' / ');
}

/** Frame height over width, from the same aspect ratio `frameAspect` uses ("3:4" -> 1.333). */
export function frameRatio(manifest: PortraitManifest | null): number {
  const [w, h] = frameAspect(manifest).split('/').map((v) => Number(v.trim()));
  return h / w;
}

/** Human name of the image generator from its id: the part after the last "/", hyphens as spaces, title case
 * ("bytedance/seedream-5-pro" -> "Seedream 5 Pro"). */
export function generatorName(raw: string): string {
  return (raw.split('/').pop() ?? raw)
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** True once any model has a rendered portrait, so layouts can reserve the thumbnail slot for every model. */
export function anyRendered(manifest: PortraitManifest | null): boolean {
  return Object.values(manifest?.portraits ?? {}).some((p) => infoFrom(p)?.full);
}

export interface PortraitView {
  info: PortraitInfo | null;
  /** The placeholder line when there is no image. */
  statusText: string | null;
  entry: PortraitEntry | null;
}

export function portraitFor(manifest: PortraitManifest | null, model: ModelProfile): PortraitView {
  const entry = manifest?.portraits[model.model_id] ?? null;
  const info = infoFrom(entry ?? undefined);
  if (!entry || !info) return { info: null, statusText: PORTRAITS.statusText.pending, entry: null };
  if (info.full) return { info, statusText: null, entry };
  const text = entry.status === 'rendered' ? PORTRAITS.statusText.pending : PORTRAITS.statusText[entry.status];
  return { info, statusText: text ?? PORTRAITS.statusText.pending, entry };
}

/** Initials for the empty avatar: first letter of up to two words, digits kept ("GPT-6.2 Sol" -> "GS"). */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));
  return words
    .slice(0, 2)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, '').charAt(0))
    .join('')
    .toUpperCase();
}
