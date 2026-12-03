/**
 * Hero (manual §4, Ora-style; David, 2026-12-02): the brand line and a centred H1, nothing else. The sticky section
 * nav below the hero is the only menu. The self-portraits float around the headline as a constellation on wide
 * screens and become a horizontal strip on narrower ones. Motion per manual §8, off under reduced motion.
 */
import type { LeaderboardPayload, ModelProfile } from '../types';
import { useState } from 'react';
import { frameAspect, frameRatio, initials, PORTRAITS, portraitFor, useManifest } from '../utils/portraits';
import { useElementWidth } from './ui';

/** Page sections in order. */
export const PAGE_SECTIONS = [
  { id: 'collection', label: 'The collection' },
  { id: 'findings', label: 'Key findings' },
  { id: 'heatmap', label: 'Matrix' },
  { id: 'rankings', label: 'Rankings & fingerprints' },
  { id: 'trait-space', label: 'Trait map' },
  { id: 'find-your-model', label: 'Find your model' },
  { id: 'method', label: 'Method & data' },
] as const;

/**
 * Constellation layout. Each slot is on one side of the text block; `fx` places it across that side's free zone
 * (0 = next to the text, 1 = at the page edge), `w` is its width when the zone is `zoneDesign` px wide (frames
 * scale with the zone), `y` its top in px from the top of the portrait area. Positions are fixed, so every render
 * is the same. On each side no two frames share both a horizontal and a vertical range, with at least 20px between
 * neighbours, so the float drift (at most `FLOAT.maxAmp` px each) never makes them touch the text or each other.
 */
const CONSTELLATION = {
  minWidth: 1320,
  maxWidth: 1440,
  /** Height of the portrait area; the H1 is centred vertically inside it. */
  height: 700,
  padTop: 20,
  padBottom: 36,
  textHalf: 370,
  textGap: 20,
  /** Smallest gap between a frame and the viewport edge, drift included (the float amplitude is added on top). */
  edge: 36,
  /** A frame whose bottom sits within this many px of the area's foot shows its name tooltip above it, so the
   * tooltip never slides under the sticky nav. */
  tipFlipZone: 90,
  zoneDesign: 318,
  slots: [
    // Row 1 (top)
    { side: 'L', fx: 0.04, w: 94, y: 12 },
    { side: 'R', fx: 0.08, w: 90, y: 0 },
    { side: 'L', fx: 1.0, w: 112, y: 0 },
    { side: 'R', fx: 0.94, w: 110, y: 24 },
    // Row 2
    { side: 'L', fx: 0.22, w: 84, y: 172 },
    { side: 'R', fx: 0.02, w: 102, y: 152 },
    { side: 'L', fx: 0.96, w: 98, y: 184 },
    { side: 'R', fx: 0.98, w: 88, y: 208 },
    // Row 3
    { side: 'L', fx: 0.02, w: 104, y: 332 },
    { side: 'R', fx: 0.42, w: 94, y: 336 },
    { side: 'L', fx: 0.92, w: 88, y: 348 },
    { side: 'R', fx: 1.0, w: 92, y: 374 },
    // Row 4
    { side: 'L', fx: 0.56, w: 82, y: 472 },
    { side: 'R', fx: 0.0, w: 82, y: 480 },
    { side: 'L', fx: 1.0, w: 88, y: 506 },
    { side: 'R', fx: 1.0, w: 88, y: 506 },
    // Row 5 (bottom inner accents, up to 18 models)
    { side: 'L', fx: 0.0, w: 80, y: 572 },
    { side: 'R', fx: 0.44, w: 82, y: 576 },
  ],
} as const;

/**
 * Hero motion (manual §8). Text rises in sequence, portraits fade in staggered, then each portrait drifts on its own
 * slow loop. Every value per portrait comes from its index, so the motion is the same on every visit.
 */
const MOTION = {
  textStepMs: 120,
  textDurMs: 560,
  portraitStartMs: 300,
  portraitStepMs: 40,
  portraitDurMs: 600,
} as const;
const FLOAT = { minDurS: 6, maxDurS: 10, minAmp: 4, maxAmp: 6 } as const;

function floatStyle(i: number): React.CSSProperties {
  const span = FLOAT.maxDurS - FLOAT.minDurS;
  const dur = FLOAT.minDurS + ((i * 7) % 9) * (span / 8);
  const amp = FLOAT.minAmp + (i % (FLOAT.maxAmp - FLOAT.minAmp + 1));
  const angle = i * 2.39996; // golden angle: neighbouring portraits drift in unrelated directions
  return {
    '--fx': `${(Math.cos(angle) * amp).toFixed(2)}px`,
    '--fy': `${(Math.sin(angle) * amp).toFixed(2)}px`,
    animationDuration: `${dur.toFixed(2)}s`,
    animationDelay: `${(-((i * 1.37) % dur)).toFixed(2)}s`,
  } as React.CSSProperties;
}

const textIn = (step: number): React.CSSProperties => ({
  animationDelay: `${step * MOTION.textStepMs}ms`,
  animationDuration: `${MOTION.textDurMs}ms`,
});
const portraitIn = (i: number): React.CSSProperties => ({
  animationDelay: `${MOTION.portraitStartMs + i * MOTION.portraitStepMs}ms`,
  animationDuration: `${MOTION.portraitDurMs}ms`,
});

const HERO_CSS = `
@keyframes mpb-hero-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes mpb-hero-pop { from { opacity: 0; transform: translateY(8px) scale(0.97); } to { opacity: 1; transform: none; } }
@keyframes mpb-hero-float { 0%, 100% { translate: 0 0; } 50% { translate: var(--fx) var(--fy); } }
.mpb-hero-rise { animation-name: mpb-hero-rise; animation-timing-function: cubic-bezier(.2,.7,.2,1); animation-fill-mode: both; }
.mpb-hero-pop { animation-name: mpb-hero-pop; animation-timing-function: cubic-bezier(.2,.7,.2,1); animation-fill-mode: both; }
.mpb-hero-float { animation-name: mpb-hero-float; animation-timing-function: ease-in-out; animation-iteration-count: infinite; }
.mpb-hero-float:hover, .mpb-hero-float:focus-within { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) {
  .mpb-hero-rise, .mpb-hero-pop, .mpb-hero-float { animation: none !important; }
}
`;

/** Strip frame widths under the constellation breakpoint. */
const STRIP = { narrow: 144, wide: 156 } as const;

export const kicker = 'text-[0.84375rem] font-medium uppercase tracking-[0.07em]';

/** Kicker (manual §6): ink-3 caps with a small 6px coral square in front. Coral is never text. */
export function Kicker({ children, as: Tag = 'div', className = '', id }: { children: React.ReactNode; as?: 'div' | 'span' | 'h2' | 'h3'; className?: string; id?: string }) {
  return (
    <Tag id={id} className={`${kicker} flex items-center gap-2 text-ink-3 ${className}`}>
      <span aria-hidden="true" className="block size-[6px] shrink-0 bg-coral" />
      <span>{children}</span>
    </Tag>
  );
}

/** Hide a horizontal scroller's scrollbar (Firefox and WebKit) and fade its edges so it still reads as scrollable. */
export const hscrollHidden = 'overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';
export const edgeFade: React.CSSProperties = {
  maskImage: 'linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent)',
  WebkitMaskImage: 'linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent)',
};

/**
 * One self-portrait in the manifest's frame shape: the image when rendered, otherwise the one placeholder used
 * everywhere: card-soft with the model's initials and its status line ("Portrait coming", or why there is none).
 */
export function PortraitFrame({
  model,
  size = 'sm',
  eager = false,
  rounded = 'rounded-[4px]',
}: {
  model: ModelProfile;
  size?: 'xs' | 'sm' | 'lg';
  eager?: boolean;
  rounded?: string;
}) {
  const manifest = useManifest();
  const p = portraitFor(manifest, model);
  const src = size === 'lg' ? p.info?.md : p.info?.thumb;
  // The large frame shows the cached thumb, blurred, until the md image has loaded, then fades the md in.
  const under = size === 'lg' ? p.info?.thumb : null;
  const [loaded, setLoaded] = useState<string | null>(null);
  const text = {
    xs: { initials: 'text-[1rem]', line: 'text-[0.84375rem]' },
    sm: { initials: 'text-[1.5rem]', line: 'text-[0.84375rem]' },
    lg: { initials: 'text-[4rem]', line: 'text-[1.0625rem]' },
  }[size];
  return (
    <div className={`relative w-full overflow-hidden bg-card-soft ${rounded}`} style={{ aspectRatio: frameAspect(manifest) }}>
      {under && (
        <img
          src={under}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="absolute inset-0 h-full w-full scale-105 object-cover blur-md"
          style={{ objectPosition: PORTRAITS.objectPosition }}
        />
      )}
      {src ? (
        <img
          ref={(img) => {
            // A cached image can finish before React attaches onLoad.
            if (under && img?.complete && img.naturalWidth > 0 && loaded !== src) setLoaded(src);
          }}
          src={src}
          alt={`Self-portrait of ${model.name}, painted from the prompt it wrote about itself`}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={under ? () => setLoaded(src) : undefined}
          className={`absolute inset-0 h-full w-full object-cover ${under ? `transition-opacity duration-[160ms] ${loaded === src ? 'opacity-100' : 'opacity-0'}` : ''}`}
          style={{ objectPosition: PORTRAITS.objectPosition }}
        />
      ) : (
        <div className={`absolute inset-0 flex flex-col items-center justify-center gap-1 px-1.5 text-center ring-1 ring-rule ring-inset ${rounded}`}>
          <span aria-hidden="true" className={`${text.initials} font-semibold leading-none tracking-[-0.02em] text-ink-3`}>
            {initials(model.name) || model.lab}
          </span>
          <span className={`${text.line} leading-tight text-ink-3`}>{p.statusText}</span>
        </div>
      )}
    </div>
  );
}

/** True when the model has an image to show, so the "Self-portrait" label belongs next to it. */
export function useHasPortrait(model: ModelProfile): boolean {
  return Boolean(portraitFor(useManifest(), model).info?.thumb);
}

export function SelfPortraitLabel() {
  return <Kicker as="span" className="whitespace-nowrap">Self-portrait</Kicker>;
}

interface HeroProps {
  data: LeaderboardPayload;
  onOpenModel: (m: ModelProfile) => void;
}

export function Hero({ data, onOpenModel }: HeroProps) {
  const { models } = data;
  const C = CONSTELLATION;
  const [ref, width] = useElementWidth<HTMLDivElement>(
    typeof window !== 'undefined' ? Math.min(window.innerWidth, C.maxWidth) : 0
  );
  const constellation = width >= C.minWidth && models.length <= C.slots.length;

  return (
    <header>
      <style>{HERO_CSS}</style>
      <div
        ref={ref}
        className="relative mx-auto flex flex-col justify-center"
        style={{
          maxWidth: C.maxWidth,
          minHeight: constellation ? C.height + C.padTop + C.padBottom : undefined,
          paddingTop: constellation ? C.padTop : undefined,
          paddingBottom: constellation ? C.padBottom : undefined,
        }}
      >
        {constellation && <Constellation models={models} width={width} onOpenModel={onOpenModel} />}

        <div
          className={`relative mx-auto px-4 text-center min-[820px]:px-9 ${constellation ? '' : 'pt-10 min-[820px]:pt-14'}`}
          style={{ maxWidth: C.textHalf * 2 }}
        >
          <div className="mpb-hero-rise" style={textIn(0)}>
            <Kicker className="justify-center">Model Personality Bench</Kicker>
          </div>
          <h1
            className="mpb-hero-rise mt-5 text-[3.25rem] font-normal leading-[0.96] tracking-[-0.045em] text-ink min-[820px]:text-[5.5rem]"
            style={textIn(1)}
          >
            The personalities of {models.length} leading AI models, charted
          </h1>
        </div>

        {!constellation && <Strip models={models} narrow={width < 820} onOpenModel={onOpenModel} />}
      </div>
    </header>
  );
}

function Constellation({ models, width, onOpenModel }: { models: ModelProfile[]; width: number; onOpenModel: (m: ModelProfile) => void }) {
  const C = CONSTELLATION;
  const half = width / 2;
  const zone = half - C.textHalf - C.textGap - C.edge - FLOAT.maxAmp;
  const scale = zone / C.zoneDesign;
  const manifest = useManifest();
  const ratio = frameRatio(manifest);
  const [hovered, setHovered] = useState<number | null>(null);

  const items = models.map((m, i) => {
    const slot = C.slots[i];
    const w = Math.round(slot.w * scale);
    const h = Math.round(w * ratio);
    const offset = C.textHalf + C.textGap + slot.fx * (zone - w);
    const left = slot.side === 'L' ? half - offset - w : half + offset;
    const rendered = Boolean(portraitFor(manifest, m).info?.thumb);
    const tipAbove = slot.y + h > C.height - C.tipFlipZone;
    return { m, i, slot, w, h, left, rendered, tipAbove };
  });

  const activeTip = hovered !== null ? items[hovered] ?? null : null;

  return (
    <div aria-label="Self-portraits" className="absolute inset-x-0" style={{ top: C.padTop, height: C.height }}>
      {items.map(({ m, i, slot, w, left, rendered }) => (
        <div
          key={m.model_id}
          className="mpb-hero-pop absolute z-[1] hover:z-20 focus-within:z-20"
          style={{ left, top: slot.y, width: w, ...portraitIn(i) }}
        >
          <div className="mpb-hero-float" style={floatStyle(i)}>
            <button
              type="button"
              onClick={() => onOpenModel(m)}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered((cur) => (cur === i ? null : cur))}
              onFocus={() => setHovered(i)}
              onBlur={() => setHovered((cur) => (cur === i ? null : cur))}
              aria-label={`${rendered ? 'Self-portrait of ' : ''}${m.name}: open its profile`}
              className={`group relative block w-full rounded-[3px] text-left transition-shadow duration-100 ${
                rendered ? 'shadow-[0_1px_2px_rgba(21,19,17,0.08),0_10px_24px_-10px_rgba(21,19,17,0.22)] hover:shadow-[0_2px_4px_rgba(21,19,17,0.08),0_18px_36px_-12px_rgba(21,19,17,0.32)]' : 'hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)]'
              }`}
            >
              <PortraitFrame model={m} size="xs" eager rounded="rounded-[3px]" />
            </button>
          </div>
        </div>
      ))}
      {/* Rendered after all animated portraits in its own top layer so no floating image can ever paint over a tooltip. */}
      {activeTip && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-50 block whitespace-nowrap rounded-[8px] border border-[#cfcfcf] bg-paper px-3 py-2 leading-tight shadow-[0_4px_14px_rgba(0,0,0,0.12)]"
          style={{
            left: activeTip.slot.side === 'L' ? activeTip.left : undefined,
            right: activeTip.slot.side === 'R' ? width - (activeTip.left + activeTip.w) : undefined,
            top: activeTip.tipAbove ? undefined : activeTip.slot.y + activeTip.h + 8,
            bottom: activeTip.tipAbove ? C.height - activeTip.slot.y + 8 : undefined,
          }}
        >
          <span className="block text-[0.9375rem] font-semibold text-ink">{activeTip.m.name}</span>
          <span className="mt-0.5 block text-[0.8125rem] text-ink-3">{activeTip.m.lab}</span>
        </span>
      )}
    </div>
  );
}

function Strip({ models, narrow, onOpenModel }: { models: ModelProfile[]; narrow: boolean; onOpenModel: (m: ModelProfile) => void }) {
  const w = narrow ? STRIP.narrow : STRIP.wide;
  return (
    <div aria-label="Self-portraits" className={`${hscrollHidden} mt-8 mb-8`} style={edgeFade}>
      <ul className="flex w-max gap-3 px-4 min-[820px]:px-9">
        {models.map((m, i) => (
          <li key={m.model_id} className="mpb-hero-pop" style={{ width: w, ...portraitIn(i) }}>
            <StripItem model={m} eager={i < 4} onOpenModel={onOpenModel} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function StripItem({ model, eager, onOpenModel }: { model: ModelProfile; eager: boolean; onOpenModel: (m: ModelProfile) => void }) {
  return (
    <button type="button" onClick={() => onOpenModel(model)} className="group block w-full text-left">
      <PortraitFrame model={model} eager={eager} rounded="rounded-[3px]" />
      <span className="mt-2 block leading-tight">
        <span className="block text-[0.9375rem] font-semibold text-ink group-hover:underline group-hover:underline-offset-4">
          {model.name}
        </span>
        <span className="mt-0.5 block text-[0.8125rem] text-ink-3">{model.lab}</span>
        <span className="sr-only">: open profile</span>
      </span>
    </button>
  );
}
