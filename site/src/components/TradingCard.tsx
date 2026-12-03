/**
 * The self-portrait as a trading card (manual §4, model drawer; §8 Motion). Front: the full portrait inside a thin
 * ivory collector border with the circular lab logo mark and a subtle Flip pill overlapping the bottom corners,
 * plus a holographic foil sheen and glare spot that follow the pointer with a slight 3D tilt. Click, Enter or Space
 * flips it; the back shows the model's full verbatim prompt with no header or byline, sized so the entire prompt
 * fits cleanly. Under prefers-reduced-motion there is no tilt, the sheen is static and the flip is a cross-fade.
 */
import { useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import type { ModelProfile } from '../types';
import { portraitFor, useManifest } from '../utils/portraits';
import { useReducedMotion } from '../utils/motion';
import { PortraitFrame } from './Hero';
import { LabBadge } from './LabMark';

const TRADING_CARD = {
  maxTiltDeg: 8,
  perspectivePx: 1000,
  flipMs: 500,
  radiusPx: 16,
} as const;

const CARD_CSS = `
.mpb-tc { perspective: ${TRADING_CARD.perspectivePx}px; --mx: 50%; --my: 50%; --rx: 0deg; --ry: 0deg; }
.mpb-tc-tilt { transform: rotateX(var(--rx)) rotateY(var(--ry)); transform-style: preserve-3d; transition: transform 500ms cubic-bezier(.2,.7,.2,1); }
.mpb-tc[data-active] .mpb-tc-tilt { transition-duration: 120ms; }
.mpb-tc-flip { position: relative; transform-style: preserve-3d; transition: transform ${TRADING_CARD.flipMs}ms cubic-bezier(.45,.05,.25,1); }
.mpb-tc[data-flipped] .mpb-tc-flip { transform: rotateY(180deg); }
.mpb-tc-face { border-radius: ${TRADING_CARD.radiusPx}px; overflow: hidden; backface-visibility: hidden; -webkit-backface-visibility: hidden;
  background: #fbfaf6; box-shadow: 0 0 0 1px rgba(21,19,17,.08), 0 12px 32px rgba(0,0,0,.18); }
.mpb-tc-back { position: absolute; inset: 0; transform: rotateY(180deg); }
.mpb-tc-foil, .mpb-tc-glare { position: absolute; inset: 0; pointer-events: none; border-radius: inherit; }
.mpb-tc-foil {
  mix-blend-mode: color-dodge; opacity: .07; transition: opacity 120ms;
  background:
    repeating-linear-gradient(115deg, #ff7a8a 0%, #ffd56b 7%, #7dffb0 14%, #6bd6ff 21%, #b58cff 28%, #ff7a8a 35%),
    conic-gradient(from 90deg at var(--mx) var(--my), #ffffff22, #6bd6ff44, #ff7ad944, #ffd56b44, #ffffff22);
  background-size: 220% 220%, 100% 100%;
  background-position: var(--mx) var(--my), center;
  background-blend-mode: overlay;
}
.mpb-tc[data-active] .mpb-tc-foil { opacity: .17; }
.mpb-tc-glare {
  mix-blend-mode: overlay; opacity: 0; transition: opacity 120ms;
  background: radial-gradient(circle at var(--mx) var(--my), rgba(255,255,255,.75), rgba(255,255,255,0) 48%);
}
.mpb-tc[data-active] .mpb-tc-glare { opacity: .7; }
.mpb-tc[data-flipped] .mpb-tc-hit { pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .mpb-tc-tilt, .mpb-tc[data-flipped] .mpb-tc-flip, .mpb-tc-flip { transform: none !important; transition: none !important; }
  .mpb-tc-back { transform: none; }
  .mpb-tc-face { transition: opacity 150ms linear; backface-visibility: visible; -webkit-backface-visibility: visible; }
  .mpb-tc-back { opacity: 0; }
  .mpb-tc[data-flipped] .mpb-tc-back { opacity: 1; }
  .mpb-tc[data-flipped] .mpb-tc-front { opacity: 0; }
  .mpb-tc-glare { display: none; }
  .mpb-tc-foil, .mpb-tc[data-active] .mpb-tc-foil { opacity: .07; background-position: 50% 50%, center; }
}
`;

export function TradingCard({ model }: { model: ModelProfile }) {
  const manifest = useManifest();
  const portrait = portraitFor(manifest, model);
  const [flipped, setFlipped] = useState(false);
  const scene = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  const reset = () => {
    const el = scene.current;
    if (!el) return;
    delete el.dataset.active;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--mx', '50%');
    el.style.setProperty('--my', '50%');
  };

  const track = (e: React.PointerEvent) => {
    const el = scene.current;
    if (!el || reduced || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    const t = TRADING_CARD.maxTiltDeg;
    el.dataset.active = '';
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    el.style.setProperty('--rx', `${((0.5 - y) * 2 * t).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * 2 * t).toFixed(2)}deg`);
  };

  const flip = () => setFlipped((f) => !f);
  const label = flipped
    ? `Self-portrait card of ${model.name}, showing how it described itself. Flip back to the portrait.`
    : `Self-portrait card of ${model.name}. Flip it to read how it described itself.`;

  return (
    <div
      ref={scene}
      className="mpb-tc relative"
      data-flipped={flipped ? '' : undefined}
      onPointerMove={track}
      onPointerLeave={reset}
    >
      <style>{CARD_CSS}</style>
      <div className="mpb-tc-tilt">
        <div className="mpb-tc-flip">
          <div className="mpb-tc-face mpb-tc-front relative p-1.5" aria-hidden={flipped}>
            <div className="relative overflow-hidden rounded-[11px]">
              <PortraitFrame model={model} size="lg" eager rounded="rounded-[11px]" />
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[11px] shadow-[inset_0_0_0_1px_rgba(21,19,17,0.14)]" />
              {/* Soft bottom vignette so overlapping corner badges read crisply on light or dark artwork */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/30 to-transparent"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center justify-center rounded-full bg-[#fbfaf6] p-[2px] shadow-[0_2px_10px_rgba(0,0,0,0.28)]"
              >
                <LabBadge lab={model.lab} openWeights={model.open_weights} size={28} />
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex h-[32px] items-center gap-1.5 rounded-full bg-[#fbfaf6]/92 px-3 text-[0.84375rem] font-medium text-ink shadow-[0_2px_10px_rgba(0,0,0,0.22)] ring-1 ring-black/10 backdrop-blur-sm"
              >
                <RotateCw size={13} strokeWidth={2} />
                Flip
              </span>
            </div>
            <span className="mpb-tc-foil" aria-hidden="true" />
            <span className="mpb-tc-glare" aria-hidden="true" />
          </div>

          <div
            className="mpb-tc-face mpb-tc-back flex cursor-pointer flex-col p-1.5"
            aria-hidden={!flipped}
            inert={!flipped}
            onClick={() => {
              if (!window.getSelection()?.toString()) flip();
            }}
          >
            <div className="flex min-h-0 flex-1 flex-col rounded-[11px] px-3 py-2.5 shadow-[inset_0_0_0_1px_rgba(21,19,17,0.14)]">
              <CardBack entry={portrait.entry} />
            </div>
          </div>
        </div>
      </div>
      <button
        type="button"
        className="mpb-tc-hit absolute inset-0 z-10 cursor-pointer rounded-[16px]"
        aria-pressed={flipped}
        aria-label={label}
        onClick={flip}
      />
    </div>
  );
}

/** Verbatim prompt written by the model, sized compactly so the entire prompt fits cleanly on the back. */
function CardBack({ entry }: { entry: ReturnType<typeof portraitFor>['entry'] }) {
  if (!entry) {
    return (
      <div className="flex flex-1 items-center">
        <p className="text-[0.8125rem] leading-[1.4] text-ink-2">
          Each model writes the prompt for its own portrait and one image model paints all of them. This one is not
          painted yet.
        </p>
      </div>
    );
  }
  const reply = entry.model_prompt;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {reply && <p className="my-auto text-[0.65625rem] leading-[1.32] tracking-[-0.005em] text-ink">{reply}</p>}
      {entry.status === 'withheld' && entry.withheld_reason && (
        <p className="mt-2 text-[0.75rem] leading-snug text-ink-2">Withheld: {entry.withheld_reason}</p>
      )}
    </div>
  );
}
