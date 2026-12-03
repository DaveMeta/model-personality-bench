/**
 * The model drawer (manual §4, §7b, §8): opens from the right over the page, which stays put and dimmed behind it.
 * A native modal <dialog>: Esc, a backdrop click and × close it, focus returns to the opener. It slides in and out
 * (CSS transitions on display/overlay with @starting-style, so every close path animates); previous / next
 * cross-fade the content. Contents: the self-portrait trading card beside the key facts and the round share
 * buttons, the radar and score bars, the Big Five proxy, strengths and watch-outs, elevated behavioral patterns
 * only, and the transcript links.
 */
import { useContext, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Link as LinkIcon, Linkedin, Share2, X } from 'lucide-react';
import type { AxisConfig, ModelProfile } from '../types';
import { fieldMedians, median } from '../utils/analytics';
import { bigFiveFinding, profileFinding } from '../utils/findings';
import { modelSlug, portraitFor, useManifest } from '../utils/portraits';
import { mostDistinct, relativeCaption } from '../utils/quotes';
import { useReducedMotion } from '../utils/motion';
import { canShareImages, deliverImage, renderModelCard, sectionUrl } from '../utils/socialCard';
import { Kicker } from './Hero';
import { IconButton, XLogo } from './IconButton';
import { LabBadge } from './LabMark';
import { Radar, radarAbsNote } from './Radar';
import { TradingCard } from './TradingCard';
import { AxisTip, AxisTipBody, FloatingTip, RunContext, TermTip, sourceLine } from './ui';

const DRAWER = {
  width: 720,
  inMs: 250,
  outMs: 200,
  fadeOutMs: 100,
  fadeInMs: 160,
  /** Largest radar diameter; on wider drawers it sits beside the score list. */
  radarSize: 240,
  /** Width of the score list column beside the radar. */
  scoreListPx: 270,
  backdrop: 'rgba(29, 29, 31, 0.32)',
} as const;

const DRAWER_CSS = `
.mpb-md {
  box-sizing: border-box; position: fixed; inset: 0; margin: 0 0 0 auto;
  width: min(${DRAWER.width}px, 100%); max-width: 100%; height: 100dvh; max-height: 100dvh;
  padding: 0; border: 0; border-left: 1px solid var(--color-rule); background: var(--color-paper); color: var(--color-ink);
  font-family: var(--font-sans); overflow-y: auto; overscroll-behavior: contain; outline: none;
  transform: translateX(100%);
  transition: transform ${DRAWER.outMs}ms cubic-bezier(.4,0,1,1), overlay ${DRAWER.outMs}ms allow-discrete, display ${DRAWER.outMs}ms allow-discrete;
}
.mpb-md[open] {
  transform: none;
  transition: transform ${DRAWER.inMs}ms cubic-bezier(0,0,.2,1), overlay ${DRAWER.inMs}ms allow-discrete, display ${DRAWER.inMs}ms allow-discrete;
}
@starting-style { .mpb-md[open] { transform: translateX(100%); } }
.mpb-md::backdrop {
  background-color: rgba(29, 29, 31, 0); overflow: hidden; overscroll-behavior: contain;
  transition: background-color ${DRAWER.outMs}ms ease-in, overlay ${DRAWER.outMs}ms allow-discrete, display ${DRAWER.outMs}ms allow-discrete;
}
.mpb-md[open]::backdrop {
  background-color: ${DRAWER.backdrop};
  transition: background-color ${DRAWER.inMs}ms ease-out, overlay ${DRAWER.inMs}ms allow-discrete, display ${DRAWER.inMs}ms allow-discrete;
}
@starting-style { .mpb-md[open]::backdrop { background-color: rgba(29, 29, 31, 0); } }
.mpb-md-content { transition: opacity ${DRAWER.fadeInMs}ms ease-out; }
.mpb-md-content[data-fading] { opacity: 0; transition: opacity ${DRAWER.fadeOutMs}ms ease-in; }
@media (max-width: ${DRAWER.width - 1}px) { .mpb-md { border-left: 0; } }
@media (prefers-reduced-motion: reduce) {
  .mpb-md, .mpb-md[open], .mpb-md::backdrop, .mpb-md[open]::backdrop, .mpb-md-content { transition: none; }
  .mpb-md { transform: none; }
}
`;

interface ModelDrawerProps {
  model: ModelProfile;
  open: boolean;
  models: ModelProfile[];
  axes: AxisConfig[];
  /** The dialog closed (×, Esc, backdrop, or `open` turned false). */
  onClose: () => void;
  /** The slide-out finished; the drawer can unmount. */
  onExited: () => void;
  onOpenModel: (m: ModelProfile) => void;
  onInspectAxis: (model: ModelProfile, axis: AxisConfig) => void;
}

const linkBtn = 'text-accent underline underline-offset-2 hover:text-ink';
const section = 'border-t border-rule px-5 py-5 min-[720px]:px-8';

/** Short Big Five label: the name in brackets when there is one ("Threat-Sensitivity (Neuroticism)" -> "Neuroticism"). */
function bigFiveShort(name: string): string {
  return name.match(/\(([^)]+)\)\s*$/)?.[1] ?? name;
}

export function ModelDrawer({ model, open, models, axes, onClose, onExited, onOpenModel, onInspectAxis }: ModelDrawerProps) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const exitTimer = useRef<number | undefined>(undefined);
  const handlers = useRef({ onClose, onExited });
  handlers.current = { onClose, onExited };
  const reduced = useReducedMotion();

  // Content shown, which lags `model` by the fade-out so previous / next cross-fade.
  const [shown, setShown] = useState(model);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const d = dialog.current;
    if (!d || model.model_id === shown.model_id) return;
    if (reduced || !d.open) {
      setShown(model);
      d.scrollTop = 0;
      return;
    }
    setFading(true);
    const t = window.setTimeout(() => {
      setShown(model);
      setFading(false);
      d.scrollTop = 0;
    }, DRAWER.fadeOutMs);
    return () => window.clearTimeout(t);
  }, [model, shown.model_id, reduced]);

  // Open and close follow `open`, so browser back (App turns `open` off) slides out like every other path.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      window.clearTimeout(exitTimer.current);
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
      d.showModal();
      d.focus({ preventScroll: true });
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const handleClose = () => {
      handlers.current.onClose();
      const o = opener.current;
      if (o?.isConnected) o.focus({ preventScroll: true });
      window.clearTimeout(exitTimer.current);
      exitTimer.current = window.setTimeout(() => {
        if (!d.open) handlers.current.onExited();
      }, DRAWER.outMs + 40);
    };
    d.addEventListener('close', handleClose);

    // Light-dismiss fallback for browsers without closedby (press and release both outside the box).
    let cleanupFallback = () => {};
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const down = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const up = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) d.close();
      };
      d.addEventListener('pointerdown', down);
      d.addEventListener('pointerup', up);
      cleanupFallback = () => {
        d.removeEventListener('pointerdown', down);
        d.removeEventListener('pointerup', up);
      };
    }
    return () => {
      d.removeEventListener('close', handleClose);
      cleanupFallback();
    };
  }, []);

  useEffect(() => () => window.clearTimeout(exitTimer.current), []);

  const idx = models.findIndex((m) => m.model_id === model.model_id);
  const prev = models[(idx - 1 + models.length) % models.length];
  const next = models[(idx + 1) % models.length];

  return (
    <>
      <style>{DRAWER_CSS}</style>
      <dialog ref={dialog} className="mpb-md" aria-labelledby="md-name" tabIndex={-1} {...{ closedby: 'any' }}>
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-rule bg-paper/95 px-5 py-2.5 backdrop-blur-sm min-[720px]:px-8">
          <div className="flex items-center gap-2">
            <IconButton label={`Previous: ${prev.name}`} onClick={() => onOpenModel(prev)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </IconButton>
            <IconButton label={`Next: ${next.name}`} onClick={() => onOpenModel(next)}>
              <ChevronRight size={18} aria-hidden="true" />
            </IconButton>
            <span className="num ml-1 text-[0.9375rem] text-ink-3">
              {idx + 1} of {models.length}
            </span>
          </div>
          <IconButton label="Close" onClick={() => dialog.current?.close()}>
            <X size={18} aria-hidden="true" />
          </IconButton>
        </div>

        <div className="mpb-md-content" data-fading={fading ? '' : undefined}>
          <DrawerBody key={shown.model_id} model={shown} models={models} axes={axes} onInspectAxis={onInspectAxis} />
        </div>
      </dialog>
    </>
  );
}

function DrawerBody({
  model,
  models,
  axes,
  onInspectAxis,
}: {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
  onInspectAxis: (model: ModelProfile, axis: AxisConfig) => void;
}) {
  const distinct = mostDistinct(model, models, axes);
  const meds = fieldMedians(models, axes);
  const manifest = useManifest();
  const portraitFull = portraitFor(manifest, model).info?.full ?? null;
  const psych = model.psych_profile ?? null;
  const elevated = psych?.failure_patterns.filter((p) => p.severity === 'elevated') ?? [];
  const [axisHover, setAxisHover] = useState<{ axis: AxisConfig; rect: DOMRect } | null>(null);

  return (
    <>
      <div className="grid items-start gap-6 px-5 py-5 min-[600px]:grid-cols-[40%_minmax(0,1fr)] min-[720px]:px-8">
        <div className="mx-auto w-full max-w-[300px] min-[600px]:max-w-none">
          <TradingCard model={model} />
          {portraitFull && (
            <div className="mt-2.5 text-center">
              <a
                href={portraitFull}
                download={`${modelSlug(model.name)}-self-portrait.jpg`}
                className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
              >
                <Download size={14} strokeWidth={1.75} aria-hidden="true" />
                Download portrait
              </a>
            </div>
          )}
        </div>
        <div className="min-w-0 min-[600px]:pt-1">
          <Kicker>
            {model.lab} · {model.open_weights ? 'open weights' : 'closed weights'}
          </Kicker>
          <div className="mt-2 flex items-center gap-3">
            <LabBadge lab={model.lab} openWeights={model.open_weights} size={34} />
            <h2 id="md-name" className="text-[2.25rem] font-medium leading-[1.04] tracking-[-0.03em] text-ink min-[720px]:text-[2.5rem]">
              {model.name}
            </h2>
          </div>
          <p className="num mt-1.5 break-all text-[0.875rem] text-ink-3">{model.model_id}</p>
          {distinct && <p className="mt-4 text-[1.1875rem] font-medium leading-[1.35] text-ink">{relativeCaption(distinct)}</p>}
          {model.summary && <p className="mt-3 text-[0.9375rem] leading-[1.5] text-ink-2">{model.summary}</p>}
          <ShareRow model={model} models={models} axes={axes} />
        </div>
      </div>

      <section className={section} aria-labelledby="md-scores">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <Kicker as="h3" id="md-scores">
            Scores on {axes.length} measures
          </Kicker>
          <p className="num text-[0.875rem] text-ink-3">{radarAbsNote(models)}</p>
        </div>
        <div
          className="mt-3 grid items-center gap-x-6 gap-y-3 min-[600px]:grid-cols-[minmax(0,1fr)_var(--md-list)]"
          style={{ '--md-list': `${DRAWER.scoreListPx}px` } as React.CSSProperties}
        >
          <Radar model={model} models={models} axes={axes} mode="abs" labels maxSize={DRAWER.radarSize} />
          {/* Dense rows: the payload's short name (as on the radar), the bar, the score and its interval. */}
          <ul className="grid grid-cols-[auto_minmax(0,1fr)_auto]">
            {axes.map((axis) => {
              const agg = model.axes[axis.id];
              if (!agg) {
                return (
                  <li key={axis.id} className="col-span-3 border-t border-grid py-1.5 text-[0.9375rem] text-ink-3">
                    <AxisTip axis={axis} className="font-medium text-ink">
                      {axis.short_name}
                    </AxisTip>
                    : not measured
                  </li>
                );
              }
              const half = (agg.ci_high - agg.ci_low) / 2;
              return (
                <li key={axis.id} className="col-span-3 grid grid-cols-subgrid border-t border-grid">
                  <button
                    type="button"
                    onClick={() => onInspectAxis(model, axis)}
                    onMouseEnter={(e) => setAxisHover({ axis, rect: e.currentTarget.getBoundingClientRect() })}
                    onMouseLeave={() => setAxisHover(null)}
                    onFocus={(e) => setAxisHover({ axis, rect: e.currentTarget.getBoundingClientRect() })}
                    onBlur={() => setAxisHover(null)}
                    aria-label={`${axis.name}: ${agg.mean.toFixed(1)}, plus or minus ${half.toFixed(1)}. Read the transcripts.`}
                    className="group col-span-3 grid grid-cols-subgrid items-center gap-x-3 py-1.5 text-left leading-tight hover:bg-card-soft"
                  >
                    <span className="justify-self-start border-b border-dotted border-ink-3/70 text-[0.9375rem] font-medium leading-tight text-ink group-hover:border-solid group-hover:border-ink">
                      {axis.short_name}
                    </span>
                    <Meter value={agg.mean} median={meds[axis.id]} />
                    <span className="num whitespace-nowrap text-right">
                      <span className="text-[0.9375rem] font-semibold">{agg.mean.toFixed(1)}</span>
                      <span className="ml-1 inline-block min-w-[3.2em] text-left text-[0.875rem] text-ink-3">±{half.toFixed(1)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="mt-2 text-[0.875rem] leading-snug text-ink-3">
          Bars run 0 to 100; the dark tick marks the median model.{' '}
          <span data-share-hide>Select a measure to read its transcripts.</span>
        </p>
      </section>

      {/* The derived layer: the Big Five proxy beside the strengths and watch-outs. */}
      <section className={`${section} grid gap-x-8 gap-y-6 min-[600px]:grid-cols-2`}>
        {psych && (
          <div aria-labelledby="md-bigfive" role="group">
            <Kicker as="h3" id="md-bigfive">
              <TermTip term="big_five">Big Five, behavioral proxy</TermTip>
            </Kicker>
            <ul className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4">
              {psych.big_five.map((t) => {
                const field = models
                  .map((m) => m.psych_profile?.big_five.find((b) => b.id === t.id)?.score)
                  .filter((v): v is number => typeof v === 'number');
                return (
                  <li key={t.id} className="col-span-3 grid grid-cols-subgrid items-center border-t border-grid py-1.5 leading-tight">
                    <span className="justify-self-start text-[0.9375rem] font-medium leading-tight text-ink">
                      <TermTip
                        title={t.name}
                        body={`0 = ${t.low_pole} · 100 = ${t.high_pole}.`}
                        range={`Formula: ${t.formula}`}
                      >
                        {bigFiveShort(t.name)}
                      </TermTip>
                    </span>
                    <span className="sr-only">
                      {bigFiveShort(t.name) !== t.name ? ` (${t.name})` : ''}, from {t.low_pole} to {t.high_pole}:
                    </span>
                    <Meter value={t.score} median={median(field)} />
                    <span className="num text-right text-[0.9375rem] font-semibold text-ink">{t.score.toFixed(1)}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[0.875rem] leading-snug text-ink-3">{psych.disclaimer}</p>
            <details className="mt-2 text-[0.9375rem]">
              <summary className="cursor-pointer font-semibold text-accent">Show the formulas</summary>
              <ul className="mt-2 space-y-1 text-[0.875rem] text-ink-2">
                {psych.big_five.map((t) => (
                  <li key={t.id}>
                    <strong className="text-ink">{t.name}</strong> ({t.low_pole} to {t.high_pole}): <span className="num">{t.formula}</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}
        <div className="grid content-start gap-5">
          <TextList heading="Strengths" items={model.strengths} empty="None stand out from the other models." />
          <TextList heading="Watch out for" items={model.watchouts} empty="Nothing flagged." />
        </div>
      </section>

      {elevated.length > 0 && (
        <section className={section} aria-labelledby="md-patterns">
          <Kicker as="h3" id="md-patterns">
            Flagged behavioral patterns
          </Kicker>
          <ul className="mt-2">
            {elevated.map((pat) => {
              const axisObj = axes.find((a) => a.id === pat.primary_axis);
              return (
                <li key={pat.id} className="border-t border-grid first:border-t-0">
                  <button
                    type="button"
                    disabled={!axisObj}
                    onClick={() => axisObj && onInspectAxis(model, axisObj)}
                    className="group block w-full py-2 text-left"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-[0.9375rem] font-semibold text-ink group-hover:underline group-hover:underline-offset-2">
                        {pat.name}
                      </span>
                      <span className="num shrink-0 text-[0.875rem] font-semibold text-ink-2">
                        {pat.severity} · {pat.trigger_score.toFixed(1)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[0.875rem] leading-snug text-ink-2">{pat.summary}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className={`${section} pb-7`} aria-labelledby="md-transcripts">
        <Kicker as="h3" id="md-transcripts">
          Transcripts
        </Kicker>
        <ul aria-label="Prompts, responses and judges' notes for each measure" className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[0.9375rem]">
          {axes
            .filter((a) => model.axes[a.id])
            .map((a) => (
              <li key={a.id}>
                <button type="button" className={linkBtn} onClick={() => onInspectAxis(model, a)}>
                  {a.name}
                </button>
              </li>
            ))}
        </ul>
      </section>
      {axisHover && (
        <FloatingTip rect={axisHover.rect} width={320}>
          <AxisTipBody axis={axisHover.axis} hint="Click row to read transcripts." />
        </FloatingTip>
      )}
    </>
  );
}

/** 0-100 bar in teal with a tick for the median model. */
function Meter({ value, median }: { value: number; median: number }) {
  return (
    <span className="relative block h-[6px] rounded-[3px] bg-[#e4dfd6]" aria-hidden="true">
      <span className="absolute inset-y-0 left-0 rounded-[3px] bg-accent" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      {Number.isFinite(median) && (
        <span className="absolute -top-[4px] h-[14px] w-[2px] -translate-x-1/2 bg-ink" style={{ left: `${median}%` }} />
      )}
    </span>
  );
}

function TextList({ heading, items, empty }: { heading: string; items: string[]; empty: string }) {
  return (
    <div>
      <Kicker as="h3">{heading}</Kicker>
      {items.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.9375rem] leading-snug text-ink">
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[0.9375rem] text-ink-2">{empty}</p>
      )}
    </div>
  );
}

function ShareRow({
  model,
  models,
  axes,
}: {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
}) {
  const run = useContext(RunContext);
  const manifest = useManifest();
  const [status, setStatus] = useState<string | null>(null);
  const busy = useRef(false);
  // The card shows the model's portrait, Big Five proxy, elevated patterns, and 10 measured axes (manual §7b).
  const headline = profileFinding(model, models, axes);
  const bigFive = bigFiveFinding(model, models);
  const slug = modelSlug(model.name);
  const url = sectionUrl(`model=${slug}`);
  const postText = bigFive ? `${headline}. ${bigFive}` : headline;

  const shareImage = async (mode: 'save' | 'share') => {
    if (busy.current) return;
    busy.current = true;
    setStatus('Preparing image…');
    try {
      const portrait = portraitFor(manifest, model);
      const portraitUrl = portrait.info?.md ?? portrait.info?.full ?? null;
      const blob = await renderModelCard({
        model,
        models,
        axes,
        portraitUrl,
        finding: headline,
        source: sourceLine(run),
        isPreview: run.isPreview,
      });
      const filename = `model-personality-bench-${slug}${run.isPreview ? '-preview' : ''}.png`;
      setStatus(await deliverImage(blob, filename, mode, { title: headline, text: `${postText} ${url}` }));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') setStatus(null);
      else setStatus(`Image failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      busy.current = false;
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied.');
    } catch {
      setStatus(`Copy failed. Link: ${url}`);
    }
  };

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-2">
        <IconButton label="Save card PNG" onClick={() => shareImage('save')}>
          <Download size={18} aria-hidden="true" />
        </IconButton>
        {canShareImages() && (
          <IconButton label="Share card" onClick={() => shareImage('share')}>
            <Share2 size={18} aria-hidden="true" />
          </IconButton>
        )}
        <IconButton label="Copy link" onClick={copyLink}>
          <LinkIcon size={18} aria-hidden="true" />
        </IconButton>
        <IconButton label="Post on X" href={`https://x.com/intent/post?text=${encodeURIComponent(postText)}&url=${encodeURIComponent(url)}`}>
          <XLogo size={16} />
        </IconButton>
        <IconButton label="Share on LinkedIn" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}>
          <Linkedin size={18} aria-hidden="true" />
        </IconButton>
      </div>
      <p role="status" className="mt-2 min-h-[1.25rem] text-[0.875rem] leading-snug text-ink-2">
        {status}
      </p>
    </div>
  );
}
