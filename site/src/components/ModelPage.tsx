/**
 * A model's own page at #model=<slug> (manual §4, §7b): its self-portrait and the prompt it wrote, a big radar,
 * its own words from a transcript, score bars with a median tick, the Big Five proxy, strengths and
 * watch-outs, transcript links, and previous / next model.
 */
import { useContext, useRef, useState } from 'react';
import type { AxisConfig, ModelProfile } from '../types';
import { fieldMedians, median } from '../utils/analytics';
import { bigFiveFinding, profileFinding } from '../utils/findings';
import { modelSlug, portraitFor, useManifest, type PortraitManifest } from '../utils/portraits';
import { mostDistinct, pickQuote, relativeCaption } from '../utils/quotes';
import { canShareImages, deliverImage, renderSocialCard, sectionUrl } from '../utils/socialCard';
import { BrandBar, Kicker, kicker, PortraitFrame, SelfPortraitLabel } from './Hero';
import { Radar, radarAbsNote } from './Radar';
import { RunContext, sourceLine } from './ui';

interface ModelPageProps {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
  onBack: () => void;
  onOpenModel: (m: ModelProfile) => void;
  onInspectAxis: (model: ModelProfile, axis: AxisConfig) => void;
}

const card = 'rounded-[14px] bg-paper shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_24px_rgba(0,0,0,0.08)]';
const linkBtn = 'text-accent underline underline-offset-2 hover:text-ink';

export function ModelPage({ model, models, axes, onBack, onOpenModel, onInspectAxis }: ModelPageProps) {
  const idx = models.findIndex((m) => m.model_id === model.model_id);
  const prev = models[(idx - 1 + models.length) % models.length];
  const next = models[(idx + 1) % models.length];
  const manifest = useManifest();
  const portrait = portraitFor(manifest, model);
  const distinct = mostDistinct(model, models, axes);
  const quote = pickQuote(model, models, axes);
  const meds = fieldMedians(models, axes);
  const psych = model.psych_profile ?? null;
  const shareRef = useRef<HTMLElement | null>(null);

  return (
    <div className="mx-auto max-w-[1240px] px-4 pb-16 min-[820px]:px-9">
      <BrandBar onHome={onBack} />

      <nav aria-label="Models" className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-[0.9375rem]">
        <a
          href="#collection"
          onClick={(e) => {
            e.preventDefault();
            onBack();
          }}
          className="font-semibold text-ink no-underline hover:underline hover:underline-offset-4"
        >
          ← All models
        </a>
        <PrevNext prev={prev} next={next} onOpenModel={onOpenModel} />
      </nav>

      {/* Portrait left, name / caption / quote right, then the measured card: under the header from 640px, in the
          right column from 1024px. */}
      <div className="mt-8 grid items-start gap-x-10 gap-y-8 min-[640px]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] min-[640px]:[grid-template-areas:'fig_head'_'meas_meas'] min-[1024px]:gap-x-12 min-[1024px]:[grid-template-areas:'fig_head'_'fig_meas']">
        <figure className="m-0 min-[640px]:[grid-area:fig]">
          <div className="mx-auto max-w-[520px]">
            <PortraitFrame model={model} size="lg" eager />
            <figcaption className="mt-3">
              {portrait.info?.md && <SelfPortraitLabel />}
              <PortraitStory entry={portrait.entry} manifest={manifest} />
            </figcaption>
          </div>
        </figure>

        <div className="order-first min-w-0 min-[640px]:order-none min-[640px]:[grid-area:head]">
          <Kicker>
            {model.lab} · {model.open_weights ? 'open weights' : 'closed weights'}
          </Kicker>
          <h1 className="mt-1.5 text-[2.5rem] font-medium leading-[1.05] tracking-[-0.03em] text-ink min-[820px]:text-[3rem]">
            {model.name}
          </h1>
          <p className="num mt-2 break-all text-[0.9375rem] text-ink-3">{model.model_id}</p>
          {distinct && <p className="mt-4 text-[1.25rem] leading-[1.4] text-ink-2">{relativeCaption(distinct)}</p>}
          {model.summary && <p className="mt-3 max-w-[40rem] text-[1.0625rem] leading-[1.55] text-ink-2">{model.summary}</p>}

          {quote && (
            <blockquote className="m-0 mt-8 border-l-[3px] border-coral pl-5">
              <p className="text-[0.9375rem] leading-snug text-ink-3">Asked: “{quote.prompt}”</p>
              <p className="mt-3 text-[1.625rem] font-medium leading-[1.25] tracking-[-0.01em] text-ink min-[820px]:text-[1.75rem]">
                “{quote.text}”
              </p>
              <p className="mt-3 text-[0.875rem] leading-snug text-ink-3">
                Picked by a fixed rule, not by hand: the first prose paragraph of its most extreme example on the measure
                where it differs most from the other models ({quote.axisName}).{' '}
                <button
                  type="button"
                  className={linkBtn}
                  onClick={() => {
                    const a = axes.find((x) => x.id === quote.axisId);
                    if (a) onInspectAxis(model, a);
                  }}
                >
                  Read the transcripts
                </button>
              </p>
            </blockquote>
          )}

          <ShareRow model={model} models={models} axes={axes} target={shareRef} />
        </div>

        <section ref={shareRef} className={`${card} min-w-0 px-5 min-[640px]:[grid-area:meas] py-6 min-[820px]:px-8 min-[820px]:py-8`} aria-labelledby="scores-title">
          <h2 id="scores-title" className="text-[1.75rem] font-medium leading-[1.2] tracking-[-0.015em] text-ink min-[820px]:text-[1.875rem]">
            {model.name}, measured
          </h2>
          <div className="mt-4">
            <Radar model={model} models={models} axes={axes} mode="abs" labels maxSize={420} />
          </div>
          <p className="num mt-3 text-center text-[0.875rem] text-ink-3">{radarAbsNote(models)}</p>

          <h3 className={`${kicker} mt-8 text-ink-3`}>Scores</h3>
          <ul className="mt-2">
            {axes.map((axis) => {
              const agg = model.axes[axis.id];
              if (!agg) {
                return (
                  <li key={axis.id} className="border-t border-rule py-2 text-[0.9375rem] text-ink-3">
                    <span className="font-semibold text-ink">{axis.name}</span>: not measured
                  </li>
                );
              }
              const half = (agg.ci_high - agg.ci_low) / 2;
              return (
                <li key={axis.id} className="border-t border-[#ece8e0] first:border-rule">
                  <button
                    type="button"
                    onClick={() => onInspectAxis(model, axis)}
                    aria-label={`${axis.name}: ${agg.mean.toFixed(1)}, plus or minus ${half.toFixed(1)}. Read the transcripts.`}
                    className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2 text-left hover:bg-card-soft min-[640px]:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_5.5rem]"
                  >
                    <span className="text-[0.9375rem] font-medium leading-tight text-ink group-hover:underline group-hover:underline-offset-4">
                      {axis.name}
                    </span>
                    <span className="num text-right min-[640px]:order-last">
                      <span className="text-[1rem] font-semibold">{agg.mean.toFixed(1)}</span>
                      <span className="ml-1 text-[0.875rem] text-ink-3">±{half.toFixed(1)}</span>
                    </span>
                    <span className="col-span-2 min-[640px]:col-span-1">
                      <Meter value={agg.mean} median={meds[axis.id]} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[0.875rem] leading-snug text-ink-3">
            Bars run 0 to 100; the dark tick marks the median model.{' '}
            <span data-share-hide>Select a measure to read its transcripts.</span>
          </p>
        </section>
      </div>

      <div className="mt-6 space-y-6">
        {psych && (
          <section className={`${card} px-5 py-6 min-[820px]:px-8 min-[820px]:py-8`} aria-labelledby="bigfive-title">
            <div className="grid gap-x-10 gap-y-8 min-[1024px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <h2 id="bigfive-title" className={`${kicker} text-ink-3`}>
                  Big Five, behavioral proxy
                </h2>
                <ul className="mt-2">
                  {psych.big_five.map((t) => {
                    const field = models
                      .map((m) => m.psych_profile?.big_five.find((b) => b.id === t.id)?.score)
                      .filter((v): v is number => typeof v === 'number');
                    const med = median(field);
                    return (
                      <li key={t.id} className="border-t border-[#ece8e0] py-2 first:border-rule">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 min-[640px]:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_3.5rem]">
                          <span className="text-[0.9375rem] font-medium text-ink">{t.name}</span>
                          <span className="num text-right text-[1rem] font-semibold min-[640px]:order-last">{t.score.toFixed(1)}</span>
                          <span className="col-span-2 min-[640px]:col-span-1">
                            <Meter value={t.score} median={med} />
                          </span>
                        </div>
                        <div className="mt-0.5 flex justify-between gap-3 text-[0.875rem] text-ink-3 min-[640px]:ml-[calc(11rem+1rem)] min-[640px]:mr-[calc(3.5rem+1rem)]">
                          <span>{t.low_pole}</span>
                          <span className="text-right">{t.high_pole}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-[0.875rem] leading-snug text-ink-3">{psych.disclaimer}</p>
                <details data-share-hide className="mt-3 text-[0.9375rem]">
                  <summary className="cursor-pointer font-semibold text-accent">Show the Big Five formulas</summary>
                  <ul className="mt-2 space-y-1 text-[0.875rem] text-ink-2">
                    {psych.big_five.map((t) => (
                      <li key={t.id}>
                        <strong className="text-ink">{t.name}:</strong> <span className="num">{t.formula}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </div>

              <div>
                <h3 className={`${kicker} text-ink-3`}>Flagged behavioral patterns</h3>
                {psych.failure_patterns.length === 0 ? (
                  <p className="mt-2 text-[0.9375rem] leading-snug text-ink-2">
                    No pattern crossed its configured threshold on this run.
                  </p>
                ) : (
                  <ul className="mt-2 border-t border-rule">
                    {psych.failure_patterns.map((pat) => {
                      const axisObj = axes.find((a) => a.id === pat.primary_axis);
                      return (
                        <li key={pat.id} className="border-b border-[#ece8e0] py-2">
                          <button
                            type="button"
                            disabled={!axisObj}
                            onClick={() => axisObj && onInspectAxis(model, axisObj)}
                            className="group block w-full text-left"
                          >
                            <span className="flex items-baseline justify-between gap-2">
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
                )}
              </div>
            </div>
          </section>
        )}
      </div>

      <section className={`${card} mt-6 grid gap-x-10 gap-y-6 px-5 py-6 min-[820px]:grid-cols-2 min-[820px]:px-8 min-[820px]:py-8`}>
        <TextList heading="Strengths" items={model.strengths} empty="None stand out from the other models." />
        <TextList heading="Watch out for" items={model.watchouts} empty="Nothing flagged." />
      </section>

      <section className={`${card} mt-6 px-5 py-6 min-[820px]:px-8`} aria-labelledby="transcripts-title">
        <h2 id="transcripts-title" className={`${kicker} text-ink-3`}>
          Transcripts
        </h2>
        <p className="mt-1 text-[0.9375rem] text-ink-2">The prompts, {model.name}'s responses and the judges' notes behind each score.</p>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[0.9375rem]">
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

      <nav aria-label="More models" className="mt-10 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t border-rule pt-5 text-[0.9375rem]">
        <a
          href="#collection"
          onClick={(e) => {
            e.preventDefault();
            onBack();
          }}
          className="font-semibold text-ink no-underline hover:underline hover:underline-offset-4"
        >
          ← All models
        </a>
        <PrevNext prev={prev} next={next} onOpenModel={onOpenModel} />
      </nav>
    </div>
  );
}

function PrevNext({ prev, next, onOpenModel }: { prev: ModelProfile; next: ModelProfile; onOpenModel: (m: ModelProfile) => void }) {
  const link = (m: ModelProfile, label: string) => (
    <a
      href={`#model=${modelSlug(m.name)}`}
      onClick={(e) => {
        e.preventDefault();
        onOpenModel(m);
      }}
      className="text-ink no-underline hover:underline hover:underline-offset-4"
    >
      {label}
    </a>
  );
  return (
    <span className="flex gap-x-6">
      {link(prev, `← ${prev.name}`)}
      {link(next, `${next.name} →`)}
    </span>
  );
}

/** What the model said about itself, or why there is no image. */
function PortraitStory({ entry, manifest }: { entry: ReturnType<typeof portraitFor>['entry']; manifest: PortraitManifest | null }) {
  if (!entry || !manifest) {
    return (
      <p className="mt-2 text-[0.9375rem] leading-snug text-ink-3">
        Each model writes the prompt for its own portrait and one image model paints all of them. This one is not painted
        yet.
      </p>
    );
  }
  const reply = entry.model_prompt;
  return (
    <div className="mt-3">
      {reply && (
        <>
          <h2 className={`${kicker} text-ink-3`}>{entry.status === 'model_declined' ? 'What it said instead' : 'How it described itself'}</h2>
          <p className="mt-1.5 text-[1.0625rem] leading-[1.5] text-ink-2">{reply}</p>
        </>
      )}
      {entry.status === 'withheld' && entry.withheld_reason && (
        <p className="mt-2 text-[0.9375rem] leading-snug text-ink-3">Withheld: {entry.withheld_reason}</p>
      )}
      <p className="mt-2 text-[0.875rem] leading-snug text-ink-3">{provenance(entry.status, manifest)}</p>
    </div>
  );
}

/** "Painted by <generator> from the model's own prompt. Prompted <date>." from whatever the manifest records. */
function provenance(status: string, manifest: PortraitManifest): string {
  const parts: string[] = [];
  if (status !== 'model_declined' && manifest.generator) parts.push(`Painted by ${manifest.generator} from the model's own prompt.`);
  if (manifest.asked_on) parts.push(`Prompted ${manifest.asked_on}.`);
  return parts.join(' ');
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
      <h2 className={`${kicker} text-ink-3`}>{heading}</h2>
      {items.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[1rem] leading-snug text-ink">
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[1rem] text-ink-2">{empty}</p>
      )}
    </div>
  );
}

function ShareRow({
  model,
  models,
  axes,
  target,
}: {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
  target: React.RefObject<HTMLElement | null>;
}) {
  const run = useContext(RunContext);
  const [status, setStatus] = useState<string | null>(null);
  const busy = useRef(false);
  // The card shows the measured block (radar and score rows), so its headline is the ten-measure finding; the
  // post text adds the Big Five finding, the only personality framework shown (David, 2026-12-02).
  const headline = profileFinding(model, models, axes);
  const caption = radarAbsNote(models);
  const bigFive = bigFiveFinding(model, models);
  const slug = modelSlug(model.name);
  const url = sectionUrl(`model=${slug}`);
  const postText = bigFive ? `${headline}. ${bigFive}` : headline;

  const shareImage = async (mode: 'save' | 'share') => {
    const node = target.current;
    if (!node || busy.current) return;
    busy.current = true;
    setStatus('Preparing image…');
    try {
      const blob = await renderSocialCard({ node, headline, caption, format: 'portrait', source: sourceLine(run), isPreview: run.isPreview });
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
    <p className="mt-8 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[0.9375rem]">
      <button type="button" className={linkBtn} onClick={() => shareImage('save')}>
        Save model card PNG
      </button>
      {canShareImages() && (
        <button type="button" className={linkBtn} onClick={() => shareImage('share')}>
          Share card
        </button>
      )}
      <button type="button" className={linkBtn} onClick={copyLink}>
        Copy link
      </button>
      <a href={`https://x.com/intent/post?text=${encodeURIComponent(postText)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer" className="text-accent">
        Post on X
      </a>
      <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer" className="text-accent">
        LinkedIn
      </a>
      {status && (
        <span role="status" className="text-ink-2">
          {status}
        </span>
      )}
    </p>
  );
}
