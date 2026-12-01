import type { AxisConfig, ModelProfile } from '../types';
import { readSkew } from '../utils/analytics';
import { CloseButton, Overlay, Strip } from './ui';

interface ModelProfileModalProps {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
  onClose: () => void;
  onInspectAxis: (model: ModelProfile, axis: AxisConfig) => void;
}

export function ModelProfileModal({ model, models, axes, onClose, onInspectAxis }: ModelProfileModalProps) {
  const others = models.filter((m) => m.model_id !== model.model_id);

  return (
    <Overlay label={`Profile of ${model.name}`} onClose={onClose} side="center">
      <header className="flex items-start justify-between gap-4 border-b border-rule px-4 pt-5 pb-4 sm:px-6">
        <div className="min-w-0">
          <div className="text-[0.9375rem] text-ink-3">
            {model.lab} · <span className="num break-all">{model.model_id}</span> ·{' '}
            {model.open_weights ? 'open weights' : 'closed weights'}
          </div>
          <h2 className="mt-1 font-serif text-[2rem] leading-tight text-ink">{model.name}</h2>
        </div>
        <CloseButton label="Close profile" />
      </header>

      <div className="min-h-0 overflow-y-auto px-4 py-5 sm:px-6">
        {model.summary && <p className="max-w-[46rem] text-[1.0625rem] leading-relaxed">{model.summary}</p>}

        <div className="mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2">
          <TextList heading="Strengths" items={model.strengths} empty="None stand out from the other models." />
          <TextList heading="Watch out for" items={model.watchouts} empty="Nothing flagged." />
        </div>

        <section className="mt-7 border-t border-rule pt-5" aria-labelledby="profile-fingerprint">
          <h3 id="profile-fingerprint" className="text-[1.125rem] font-semibold">
            Fingerprint
          </h3>
          <p className="mt-1 max-w-[46rem] text-[0.9375rem] text-ink-2">
            The dark mark is this model, the blue band its 95% interval, and the grey ticks the other models. Select
            a measure to read its transcripts.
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
                    className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2.5 text-left hover:bg-band sm:grid-cols-[12rem_minmax(0,1fr)_6.5rem]"
                  >
                    <span className="min-w-0">
                      <span className="block text-[1rem] font-semibold leading-tight group-hover:underline group-hover:underline-offset-4">
                        {axis.name}
                      </span>
                    </span>
                    <span className="num text-right sm:order-last">
                      <span className="text-[1.0625rem] font-semibold">{agg.mean.toFixed(1)}</span>
                      <span className="ml-1 text-[0.875rem] text-ink-2">±{half.toFixed(1)}</span>
                    </span>
                    <span className="col-span-2 block min-w-0 sm:col-span-1">
                      <Strip value={agg.mean} ciLow={agg.ci_low} ciHigh={agg.ci_high} field={field} height={18} />
                      <span className="mt-0.5 flex justify-between gap-3 text-[0.875rem] text-ink-3">
                        <span>0 · {axis.low_pole}</span>
                        <span className="text-right">{axis.high_pole} · 100</span>
                      </span>
                      {skew && (
                        <span className="mt-0.5 block text-[0.9375rem] text-ink-2">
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
