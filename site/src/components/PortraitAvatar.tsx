/**
 * A model's self-portrait as a small rounded square for chart labels: the cover-cropped thumb when rendered,
 * otherwise a neutral card-soft square with the model's initials. API is shared with the chart components.
 */
import { initials, PORTRAITS, usePortrait } from '../utils/portraits';

export function PortraitAvatar({ modelId, name, size = 28 }: { modelId: string; name: string; size?: number }) {
  const p = usePortrait(modelId);
  const box = { width: size, height: size, borderRadius: 6 } as const;
  if (p?.thumb) {
    return (
      <img
        src={p.thumb}
        alt={`Self-portrait of ${name}`}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className="inline-block shrink-0 align-middle"
        style={{ ...box, objectFit: 'cover', objectPosition: PORTRAITS.objectPosition }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center bg-card-soft align-middle font-semibold text-ink-3 ring-1 ring-rule ring-inset"
      style={{ ...box, fontSize: Math.max(13.5, Math.round(size * 0.42)), lineHeight: 1, letterSpacing: '-0.02em' }}
    >
      {initials(name)}
    </span>
  );
}
