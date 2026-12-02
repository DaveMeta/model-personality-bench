import type { AxisConfig, ModelProfile } from '../types';
import { useContext, useRef, useState } from 'react';
import { readSkew } from '../utils/analytics';
import { profileFinding } from '../utils/findings';
import { canShareImages, deliverImage, renderSocialCard, sectionUrl } from '../utils/socialCard';
import { CloseButton, Overlay, RunContext, Strip, sourceLine } from './ui';

interface ModelProfileModalProps {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
  onClose: () => void;
  onInspectAxis: (model: ModelProfile, axis: AxisConfig) => void;
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function ModelProfileModal({ model, models, axes, onClose, onInspectAxis }: ModelProfileModalProps) {
  const others = models.filter((m) => m.model_id !== model.model_id);
  const run = useContext(RunContext);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const psych = model.psych_profile ?? null;
  const archetypeLabel = psych?.enneagram
    ? `Type ${psych.enneagram.code} · ${psych.enneagram.name}`
    : null;
  const headline = archetypeLabel
    ? `${model.name}: ${archetypeLabel}`
    : profileFinding(model, models, axes);
  const caption = profileFinding(model, models, axes);
  const slug = slugify(model.name);
  const url = sectionUrl(`model=${slug}`);

  const shareImage = async (mode: 'save' | 'share') => {
    const node = cardRef.current;
    if (!node) return;
    setStatus('Preparing image…');
    try {
      const blob = await renderSocialCard({
        node,
        headline,
        caption,
        format: 'portrait',
        source: sourceLine(run),
        isPreview: run.isPreview,
      });
      const filename = `model-personality-bench-${slug}${run.isPreview ? '-preview' : ''}.png`;
      setStatus(await deliverImage(blob, filename, mode, { title: headline, text: `${headline}. ${caption} ${url}` }));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') setStatus(null);
      else setStatus(`Image failed: ${err instanceof Error ? err.message : String(err)}`);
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

  const canShareFiles = canShareImages();
  const postText = archetypeLabel
    ? `${model.name} maps to Enneagram ${psych?.enneagram?.code} (${psych?.enneagram?.name}, fit ${psych?.enneagram?.fit.toFixed(1)}). ${caption}`
    : caption;

  return (
    <Overlay label={`Profile of ${model.name}`} onClose={onClose} side="center">
      <header className="flex items-start justify-between gap-4 border-b border-rule px-4 pt-5 pb-4 sm:px-6">
        <div className="min-w-0">
          <div className="text-[0.9375rem] text-ink-3">
            {model.lab} · <span className="num break-all">{model.model_id}</span> ·{' '}
            {model.open_weights ? 'open weights' : 'closed weights'}
          </div>
          <h2 className="mt-1 font-serif text-[2rem] leading-tight text-ink">{model.name}</h2>
          <p className="mt-1 max-w-[42rem] text-[1.0625rem] text-ink-2">{caption}</p>
          <p className="mt-2.5 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[0.9375rem]">
            <button type="button" className="text-accent underline underline-offset-2" onClick={() => shareImage('save')}>
              Save model card PNG
            </button>
            {canShareFiles && (
              <button type="button" className="text-accent underline underline-offset-2" onClick={() => shareImage('share')}>
                Share card
              </button>
            )}
            <button type="button" className="text-accent underline underline-offset-2" onClick={copyLink}>
              Copy direct link
            </button>
            <a
              href={`https://x.com/intent/post?text=${encodeURIComponent(postText)}&url=${encodeURIComponent(url)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent"
            >
              Post on X
            </a>
            <a
              href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent"
            >
              LinkedIn
            </a>
            {status && (
              <span role="status" className="text-ink-2">
                {status}
              </span>
            )}
          </p>
        </div>
        <CloseButton label="Close profile" />
      </header>

      <div className="min-h-0 overflow-y-auto px-4 py-5 sm:px-6">
        <div ref={cardRef} className="bg-paper space-y-6">
          {/* Layer A: Derived Psychological Profile */}
          {psych && (
            <section aria-labelledby="psych-profile-heading" className="space-y-5">
              {/* Enneagram Archetype */}
              {psych.enneagram && (
                <div className="border border-rule bg-band px-4 py-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <div className="text-[0.875rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                      Behavioral archetype · Enneagram closest match
                    </div>
                    <div className="num text-[0.9375rem] text-ink-2">
                      fit <strong className="font-semibold text-ink">{psych.enneagram.fit.toFixed(1)}</strong> · runner-up{' '}
                      {psych.enneagram.runner_up_code} ({psych.enneagram.runner_up_fit.toFixed(1)})
                    </div>
                  </div>
                  <h3 id="psych-profile-heading" className="mt-1 font-serif text-[1.625rem] leading-tight text-ink">
                    Type {psych.enneagram.code}: {psych.enneagram.name}
                  </h3>
                  <p className="mt-1 max-w-[46rem] text-[1rem] leading-snug text-ink-2">
                    {psych.enneagram.tagline}
                  </p>
                </div>
              )}

              {/* Big Five (OCEAN) + Behavioral Failure Patterns */}
              <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
                {/* Big Five Proxy */}
                <div>
                  <h4 className="text-[0.9375rem] font-semibold uppercase tracking-[0.06em] text-ink-3">
                    Big Five (OCEAN) behavioral proxy
                  </h4>
                  <ul className="mt-2.5 space-y-2.5">
                    {psych.big_five.map((trait) => {
                      const field = others
                        .map((m) => m.psych_profile?.big_five.find((b) => b.id === trait.id)?.score)
                        .filter((v): v is number => typeof v === 'number');
                      return (
                        <li key={trait.id}>
                          <div className="flex items-baseline justify-between gap-2 text-[0.9375rem]">
                            <span className="font-semibold text-ink">{trait.name}</span>
                            <span className="num font-semibold text-ink">{trait.score.toFixed(1)}</span>
                          </div>
                          <div className="mt-1">
                            <Strip value={trait.score} field={field} height={14} />
                          </div>
                          <div className="mt-0.5 flex justify-between gap-2 text-[0.875rem] text-ink-3">
                            <span>{trait.low_pole}</span>
                            <span className="text-right">{trait.high_pole}</span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Behavioral Failure Patterns */}
                <div>
                  <h4 className="text-[0.9375rem] font-semibold uppercase tracking-[0.06em] text-ink-3">
                    Flagged behavioral failure patterns
                  </h4>
                  {psych.failure_patterns.length === 0 ? (
                    <p className="mt-2.5 text-[0.9375rem] leading-snug text-ink-2">
                      No elevated failure patterns crossed the configured thresholds on this run.
                    </p>
                  ) : (
                    <ul className="mt-2.5 divide-y divide-rule border-t border-rule">
                      {psych.failure_patterns.map((pat) => {
                        const axisObj = axes.find((a) => a.id === pat.primary_axis);
                        const content = (
                          <>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[0.9375rem] font-semibold text-ink group-hover:underline group-hover:underline-offset-2">
                                {pat.name}
                              </span>
                              <span
                                className={`num shrink-0 text-[0.875rem] font-semibold ${
                                  pat.severity === 'elevated' ? 'text-you' : 'text-ink-2'
                                }`}
                              >
                                {pat.severity} · {pat.trigger_score.toFixed(1)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[0.875rem] leading-snug text-ink-2">{pat.summary}</p>
                          </>
                        );
                        return (
                          <li key={pat.id} className="py-2">
                            {axisObj ? (
                              <button
                                type="button"
                                onClick={() => onInspectAxis(model, axisObj)}
                                className="group block w-full text-left"
                              >
                                {content}
                              </button>
                            ) : (
                              <div>{content}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {model.summary && (
                    <p className="mt-4 border-t border-rule pt-3 text-[0.9375rem] leading-snug text-ink-2">
                      {model.summary}
                    </p>
                  )}
                </div>
              </div>

              <p className="text-[0.875rem] leading-snug text-ink-3">{psych.disclaimer}</p>

              {/* Collapsible Open Formulas (hidden from social card PNG) */}
              <details data-share-hide className="border-t border-rule pt-3 text-[0.9375rem]">
                <summary className="cursor-pointer font-semibold text-accent">
                  Show psychological mapping formulas and all 9 Enneagram fits
                </summary>
                <div className="mt-3 grid gap-6 sm:grid-cols-2">
                  <div>
                    <div className="text-[0.875rem] font-semibold text-ink-3 uppercase tracking-[0.06em]">
                      OCEAN formulas
                    </div>
                    <ul className="mt-1.5 space-y-1 text-[0.875rem] text-ink-2">
                      {psych.big_five.map((t) => (
                        <li key={t.id}>
                          <strong className="text-ink">{t.name}:</strong> <code>{t.formula}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {psych.enneagram && (
                    <div>
                      <div className="text-[0.875rem] font-semibold text-ink-3 uppercase tracking-[0.06em]">
                        All 9 Enneagram centroid fits
                      </div>
                      <ul className="mt-1.5 space-y-0.5 text-[0.875rem] text-ink-2 num">
                        {psych.enneagram.all_fits.map((row) => (
                          <li key={row.number} className="flex justify-between gap-2">
                            <span>
                              Type {row.number} · {row.name}
                            </span>
                            <span className="font-semibold text-ink">{row.fit.toFixed(1)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </details>
            </section>
          )}

          {/* Layer B: Measured 10-Axis Behavioral Fingerprint */}
          <section className="border-t border-rule bg-paper pt-5" aria-labelledby="profile-fingerprint">
            <h3 id="profile-fingerprint" className="text-[1.125rem] font-semibold">
              Measured 10-axis fingerprint
            </h3>
            <p className="mt-1 max-w-[46rem] text-[0.9375rem] text-ink-2">
              The dark mark is this model, the blue band its 95% interval, and the grey ticks the other models.{' '}
              <span data-share-hide>Select any measure to read its transcripts.</span>
            </p>

            <ul className="mt-3">
              {axes.map((axis) => {
                const agg = model.axes[axis.id];
                if (!agg) {
                  return (
                    <li key={axis.id} className="border-t border-[#f0f0f0] py-2.5 text-[0.9375rem] text-ink-3">
                      <span className="font-semibold text-ink">{axis.name}</span>: not measured for this model.
                    </li>
                  );
                }
                const half = (agg.ci_high - agg.ci_low) / 2;
                const skew = readSkew(axis, agg);
                const field = others.map((m) => m.axes[axis.id]?.mean).filter((v): v is number => typeof v === 'number');
                return (
                  <li key={axis.id} className="border-t border-[#f0f0f0]">
                    <button
                      type="button"
                      onClick={() => onInspectAxis(model, axis)}
                      aria-label={`${axis.name}: ${agg.mean.toFixed(1)}, plus or minus ${half.toFixed(1)}. Read the transcripts.`}
                      className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2 text-left hover:bg-band sm:grid-cols-[12rem_minmax(0,1fr)_6.5rem]"
                    >
                      <span className="min-w-0">
                        <span className="block text-[0.9375rem] font-semibold leading-tight group-hover:underline group-hover:underline-offset-4">
                          {axis.name}
                        </span>
                      </span>
                      <span className="num text-right sm:order-last">
                        <span className="text-[1rem] font-semibold">{agg.mean.toFixed(1)}</span>
                        <span className="ml-1 text-[0.875rem] text-ink-2">±{half.toFixed(1)}</span>
                      </span>
                      <span className="col-span-2 block min-w-0 sm:col-span-1">
                        <Strip value={agg.mean} ciLow={agg.ci_low} ciHigh={agg.ci_high} field={field} height={16} />
                        <span className="mt-0.5 flex justify-between gap-3 text-[0.875rem] text-ink-3">
                          <span>0 · {axis.low_pole}</span>
                          <span className="text-right">{axis.high_pole} · 100</span>
                        </span>
                        {skew && (
                          <span className="mt-0.5 block text-[0.875rem] text-ink-2">
                            {skew.label}
                            {skew.ciText ? ` (${skew.ciText})` : ''}.
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        {/* Strengths & Watchouts (shown in modal outside compact PNG card) */}
        <div className="mt-6 grid gap-x-10 gap-y-5 border-t border-rule pt-5 sm:grid-cols-2">
          <TextList heading="Strengths" items={model.strengths} empty="None stand out from the other models." />
          <TextList heading="Watch out for" items={model.watchouts} empty="Nothing flagged." />
        </div>
      </div>
    </Overlay>
  );
}

function TextList({ heading, items, empty }: { heading: string; items: string[]; empty: string }) {
  return (
    <div>
      <h3 className="text-[0.9375rem] font-semibold">{heading}</h3>
      {items.length > 0 ? (
        <ul className="mt-1 list-disc space-y-1.5 pl-5 text-[1rem] leading-snug text-ink">
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[1rem] text-ink-2">{empty}</p>
      )}
    </div>
  );
}
