/**
 * I · The collection (manual §4): every model as a small radar of its difference from the median model, with
 * its self-portrait above the shape once one exists. A tile opens the model drawer.
 */
import type { AxisConfig, ModelProfile } from '../types';
import { anyRendered, useManifest } from '../utils/portraits';
import { Kicker, PortraitFrame } from './Hero';
import { Radar, RADAR } from './Radar';
import { AxisTip, TermTip } from './ui';

interface CollectionWallProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  onOpenModel: (m: ModelProfile) => void;
}

export function CollectionWall({ models, axes, onOpenModel }: CollectionWallProps) {
  const first = axes[0];
  const manifest = useManifest();
  const thumbs = anyRendered(manifest);
  return (
    <section id="collection" className="scroll-mt-16 pt-2 pb-2" aria-labelledby="collection-title">
      <Kicker>II · The collection</Kicker>
      <h2
        id="collection-title"
        className="mt-1.5 text-[2.5rem] font-medium leading-[1.05] tracking-[-0.03em] text-ink min-[820px]:text-[3rem]"
      >
        All {models.length} models
      </h2>
      <p className="mt-3 max-w-[46rem] text-[1.0625rem] leading-[1.5] text-ink-3">
        Each shape shows how a model differs from the{' '}
        <TermTip term="median" className="text-ink-2">
          median model
        </TermTip>
        : points outside the dashed ring score higher than most, points inside lower.{' '}
        {first && (
          <>
            {axes.length} traits, clockwise from{' '}
            <AxisTip axis={first} className="text-ink-2">
              {first.short_name}
            </AxisTip>{' '}
            at the top.
          </>
        )}
      </p>
      <DevLegend />

      <ul className="mt-6 grid grid-cols-2 gap-3 min-[640px]:grid-cols-4 min-[1024px]:grid-cols-7">
        {models.map((m) => {
          return (
            <li key={m.model_id}>
              <button
                type="button"
                onClick={() => onOpenModel(m)}
                className="group flex h-full w-full flex-col items-center rounded-[12px] bg-card-soft px-2 pt-2.5 pb-3 text-center transition-shadow duration-100 hover:shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_24px_rgba(0,0,0,0.08)]"
                aria-label={`${m.name}, ${m.lab}: open its profile`}
              >
                {thumbs && (
                  <span className="mb-1.5 block w-[52%]">
                    <PortraitFrame model={m} size="xs" rounded="rounded-[3px]" />
                  </span>
                )}
                <Radar model={m} models={models} axes={axes} mode="dev" maxSize={140} strokeWidth={1.6} />
                <span className="mt-1 block text-[0.9375rem] font-semibold leading-tight text-ink group-hover:underline group-hover:underline-offset-4">
                  {m.name}
                </span>
                <span className="block text-[0.875rem] text-ink-3">{m.lab}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Tiny legend for the tile radars: a dashed ring for the median model, the solid rim for +devSpan. */
function DevLegend() {
  return (
    <p className="mt-4 flex items-center gap-2 text-[0.875rem] text-ink-3">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" className="shrink-0">
        <circle cx="11" cy="11" r="10" fill="none" stroke={RADAR.grid} strokeWidth="1" />
        <circle cx="11" cy="11" r="5" fill="none" stroke={RADAR.medianStroke} strokeWidth="1.2" strokeDasharray="2 2" />
      </svg>
      <span className="num">Ring = median model · edge = +{RADAR.devSpan}</span>
    </p>
  );
}
