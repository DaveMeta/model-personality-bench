/**
 * Hero (manual §4, Ora-style): brand line and nav, a centred H1 and lede, large stats from the data, and the
 * Roman-numeral index. The self-portraits float around the headline as a constellation on wide screens and
 * become a horizontal strip on narrower ones.
 */
import type { LeaderboardPayload, ModelProfile } from '../types';
import { frameAspect, initials, PORTRAITS, portraitFor, useManifest } from '../utils/portraits';
import { useElementWidth } from './ui';

/** Page sections in order, with the numerals the chart kickers use too. */
export const PAGE_SECTIONS = [
  { id: 'collection', numeral: 'I', label: 'The collection' },
  { id: 'heatmap', numeral: 'II', label: 'Matrix' },
  { id: 'findings', numeral: 'III', label: 'Key findings' },
  { id: 'rankings', numeral: 'IV', label: 'Rankings & fingerprints' },
  { id: 'trait-space', numeral: 'V', label: 'Trait map' },
  { id: 'find-your-model', numeral: 'VI', label: 'Find your model' },
  { id: 'method', numeral: 'VII', label: 'Method & data' },
] as const;

export const TOP_NAV = [
  { id: 'collection', label: 'Collection' },
  { id: 'heatmap', label: 'Charts' },
  { id: 'find-your-model', label: 'Find yours' },
  { id: 'method', label: 'Method' },
] as const;

/**
 * Constellation layout. Each slot is on one side of the text block; `fx` places it across that side's free zone
 * (0 = next to the text, 1 = at the page edge), `w` is its width when the zone is `zoneDesign` px wide (frames
 * scale with the zone), `y` its top in px. Positions are fixed, so every render is the same. Slots were laid out
 * so no two frames on a side share both a horizontal and a vertical range.
 */
const CONSTELLATION = {
  minWidth: 1320,
  maxWidth: 1440,
  height: 960,
  textHalf: 370,
  textGap: 20,
  edge: 16,
  zoneDesign: 322,
  slots: [
    { side: 'L', fx: 0.05, w: 130, y: 40 },
    { side: 'R', fx: 0.1, w: 110, y: 10 },
    { side: 'L', fx: 1, w: 160, y: 0 },
    { side: 'R', fx: 0.9, w: 150, y: 60 },
    { side: 'L', fx: 0.2, w: 100, y: 250 },
    { side: 'R', fx: 0, w: 140, y: 230 },
    { side: 'L', fx: 0.95, w: 120, y: 270 },
    { side: 'R', fx: 1, w: 100, y: 310 },
    { side: 'L', fx: 0, w: 150, y: 430 },
    { side: 'R', fx: 0.55, w: 125, y: 480 },
    { side: 'L', fx: 0.85, w: 95, y: 480 },
    { side: 'R', fx: 0, w: 90, y: 690 },
    { side: 'L', fx: 0.6, w: 140, y: 670 },
    { side: 'R', fx: 1, w: 155, y: 680 },
  ],
} as const;

/** Strip frame widths under the constellation breakpoint. */
const STRIP = { narrow: 144, wide: 156 } as const;

export const kicker = 'text-[0.84375rem] font-semibold uppercase tracking-[0.08em]';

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

export function BrandBar({ onNav, onHome }: { onNav?: (id: string) => void; onHome?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-6 py-[22px] text-[0.9375rem] font-semibold">
      {onHome ? (
        <button type="button" onClick={onHome} className="text-ink hover:underline hover:underline-offset-4">
          Model Personality Bench
        </button>
      ) : (
        <span>Model Personality Bench</span>
      )}
      {onNav && (
        <nav aria-label="Main" className="hidden gap-[26px] font-medium min-[820px]:flex">
          {TOP_NAV.map((n) => (
            <a
              key={n.id}
              href={`#${n.id}`}
              onClick={(e) => {
                e.preventDefault();
                onNav(n.id);
              }}
              className="text-ink no-underline hover:underline hover:decoration-coral hover:decoration-2 hover:underline-offset-[6px]"
            >
              {n.label}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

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
  const text = {
    xs: { initials: 'text-[1rem]', line: 'text-[0.84375rem]' },
    sm: { initials: 'text-[1.5rem]', line: 'text-[0.84375rem]' },
    lg: { initials: 'text-[4rem]', line: 'text-[1.0625rem]' },
  }[size];
  return (
    <div className={`relative w-full overflow-hidden bg-card-soft ${rounded}`} style={{ aspectRatio: frameAspect(manifest) }}>
      {src ? (
        <img
          src={src}
          alt={`Self-portrait of ${model.name}, painted from the prompt it wrote about itself`}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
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
  onNav: (id: string) => void;
}

export function Hero({ data, onOpenModel, onNav }: HeroProps) {
  const { models } = data;
  const meta = data.run_metadata;
  const [ref, width] = useElementWidth<HTMLDivElement>(0);
  const constellation = width >= CONSTELLATION.minWidth && models.length <= CONSTELLATION.slots.length;
  const responses = models.reduce((sum, m) => sum + Object.values(m.axes).reduce((s, a) => s + a.n_samples, 0), 0);
  const stats = [
    { value: models.length, label: 'models' },
    ...(meta ? [{ value: meta.probes_total, label: 'tasks' }] : []),
    ...(responses > 0 ? [{ value: responses, label: 'scored responses' }] : []),
  ];

  const column = 'relative mx-auto px-4 text-center min-[820px]:px-9';

  return (
    <header>
      <div className="mx-auto max-w-[1240px] px-4 min-[820px]:px-9">
        <BrandBar onNav={onNav} />
      </div>
      <div
        ref={ref}
        className="relative mx-auto"
        style={{ maxWidth: CONSTELLATION.maxWidth, minHeight: constellation ? CONSTELLATION.height : undefined }}
      >
        {constellation && <Constellation models={models} width={width} onOpenModel={onOpenModel} />}

        <div className={column} style={{ maxWidth: CONSTELLATION.textHalf * 2 }}>
          <Kicker className="justify-center pt-10 min-[820px]:pt-16">Model Personality Bench</Kicker>
          <h1 className="mt-4 text-[3.25rem] font-medium leading-[0.98] tracking-[-0.035em] text-ink min-[820px]:text-[5.5rem]">
            The personalities of {models.length} leading AI models, charted
          </h1>
          <p className="mx-auto mt-6 max-w-[34rem] text-[1.1875rem] leading-[1.45] text-ink-2 min-[820px]:text-[1.3125rem]">
            Measured from {meta ? `${meta.probes_total} real tasks` : 'real tasks'}, not self-report quizzes. Every score links
            to the transcripts behind it.
          </p>
        </div>

        {!constellation && <Strip models={models} narrow={width < 820} onOpenModel={onOpenModel} />}

        <div className={`${column} pb-14 min-[820px]:pb-20`} style={{ maxWidth: CONSTELLATION.textHalf * 2 }}>
          <dl className={`flex flex-wrap justify-center gap-x-6 gap-y-6 min-[820px]:gap-x-12 ${constellation ? 'mt-14' : 'mt-2'}`}>
            {stats.map((st) => (
              <div key={st.label}>
                <dt className="sr-only">{st.label}</dt>
                <dd className="m-0">
                  <span className="num block text-[2.75rem] font-light leading-none tracking-[-0.03em] text-ink min-[820px]:text-[4.5rem]">
                    {st.value.toLocaleString('en-US')}
                  </span>
                  <span aria-hidden="true" className="mt-2 block text-[1rem] text-ink-3">
                    {st.label}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          <nav aria-label="On this page" className="mt-12">
            <ol className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-[1rem] font-medium">
              {PAGE_SECTIONS.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onNav(s.id);
                    }}
                    className="text-ink no-underline hover:underline hover:decoration-coral hover:decoration-2 hover:underline-offset-4"
                  >
                    <span className="num mr-1.5 text-ink-3">{s.numeral}</span>
                    {s.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </div>
    </header>
  );
}

function Constellation({ models, width, onOpenModel }: { models: ModelProfile[]; width: number; onOpenModel: (m: ModelProfile) => void }) {
  const C = CONSTELLATION;
  const half = width / 2;
  const zone = half - C.textHalf - C.textGap - C.edge;
  const scale = zone / C.zoneDesign;
  const manifest = useManifest();
  return (
    <div aria-label="Self-portraits" className="absolute inset-x-0 top-0" style={{ height: C.height }}>
      {models.map((m, i) => {
        const slot = C.slots[i];
        const w = Math.round(slot.w * scale);
        const offset = C.textHalf + C.textGap + slot.fx * (zone - w);
        const left = slot.side === 'L' ? half - offset - w : half + offset;
        const rendered = Boolean(portraitFor(manifest, m).info?.thumb);
        return (
          <button
            key={m.model_id}
            type="button"
            onClick={() => onOpenModel(m)}
            aria-label={`${rendered ? 'Self-portrait of ' : ''}${m.name}: open its page`}
            className={`group absolute block rounded-[6px] text-left transition-shadow duration-100 hover:z-20 focus-visible:z-20 ${
              rendered ? 'shadow-[0_8px_24px_rgba(0,0,0,0.10)] hover:shadow-[0_12px_32px_rgba(0,0,0,0.18)]' : 'hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)]'
            }`}
            style={{ left, top: slot.y, width: w }}
          >
            <PortraitFrame model={m} size="xs" eager rounded="rounded-[6px]" />
            <span
              className={`pointer-events-none absolute top-full z-20 mt-2 block whitespace-nowrap rounded-[8px] bg-paper px-3 py-2 leading-tight opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.08)] transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100 ${
                slot.side === 'L' ? 'left-0' : 'right-0'
              }`}
            >
              {rendered && <SelfPortraitLabel />}
              <span className="mt-0.5 block text-[0.9375rem] font-semibold text-ink">{m.name}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Strip({ models, narrow, onOpenModel }: { models: ModelProfile[]; narrow: boolean; onOpenModel: (m: ModelProfile) => void }) {
  const w = narrow ? STRIP.narrow : STRIP.wide;
  return (
    <div aria-label="Self-portraits" className={`${hscrollHidden} mt-10 mb-10`} style={edgeFade}>
      <ul className="flex w-max gap-3 px-4 min-[820px]:px-9">
        {models.map((m) => (
          <li key={m.model_id} style={{ width: w }}>
            <StripItem model={m} onOpenModel={onOpenModel} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function StripItem({ model, onOpenModel }: { model: ModelProfile; onOpenModel: (m: ModelProfile) => void }) {
  const rendered = useHasPortrait(model);
  return (
    <button type="button" onClick={() => onOpenModel(model)} className="group block w-full text-left" aria-label={`${model.name}: open its page`}>
      <PortraitFrame model={model} rounded="rounded-[6px]" />
      <span className="mt-2 block leading-tight">
        {rendered && <SelfPortraitLabel />}
        <span className="mt-0.5 block text-[0.9375rem] font-semibold text-ink group-hover:underline group-hover:underline-offset-4">
          {model.name}
        </span>
      </span>
    </button>
  );
}
