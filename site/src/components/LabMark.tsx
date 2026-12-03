/**
 * Minimal monochrome geometric lab marks designed to sit cleanly inside
 * scatter-plot circles and editorial infoboxes without rainbow brand clutter.
 */
import type { ReactNode } from 'react';
import { DISPLAY } from '../config';

const C = DISPLAY.colors;

interface LabGlyphProps {
  lab: string;
  color: string;
  scale?: number;
}

/** Pure SVG glyph centered at (0, 0) within roughly [-6.5, 6.5]. */
export function LabGlyph({ lab, color, scale = 1 }: LabGlyphProps) {
  const key = lab.toLowerCase();
  return (
    <g transform={`scale(${scale})`} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      {key.includes('openai') ? (
        /* 6-petal geometric rosette knot */
        <>
          <circle cx="0" cy="0" r="2.0" strokeWidth="1.2" />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <path
              key={deg}
              d="M 0 -2.1 C 2.3 -2.6, 3.8 -4.4, 2.2 -5.4 C 0.8 -6.2, -1.2 -5.2, -1.6 -3.2"
              strokeWidth="1.15"
              transform={`rotate(${deg})`}
            />
          ))}
        </>
      ) : key.includes('anthropic') ? (
        /* Slanted Anthropic A + companion slash */
        <>
          <path d="M -5.2 4.6 L -1.8 -4.6 L 1.6 4.6" strokeWidth="1.55" />
          <line x1="-3.7" y1="1.6" x2="0.1" y2="1.6" strokeWidth="1.35" />
          <line x1="2.4" y1="-4.6" x2="5.4" y2="4.6" strokeWidth="1.55" />
        </>
      ) : key.includes('google') ? (
        /* 4-point Gemini sparkle */
        <path
          d="M 0 -6.2 C 0.5 -2.2, 2.2 -0.5, 6.2 0 C 2.2 0.5, 0.5 2.2, 0 6.2 C -0.5 2.2, -2.2 0.5, -6.2 0 C -2.2 -0.5, -0.5 -2.2, 0 -6.2 Z"
          fill={color}
          stroke="none"
        />
      ) : key.includes('xai') ? (
        /* Diagonal slash X */
        <>
          <path d="M -4.8 4.8 L 4.8 -4.8" strokeWidth="1.75" />
          <path d="M -4.6 -4.6 L -0.4 -0.4" strokeWidth="1.65" />
          <path d="M 1.0 1.0 L 4.8 4.8" strokeWidth="1.65" />
        </>
      ) : key.includes('meta') ? (
        /* Clean infinity loop */
        <path
          d="M 0 0 C -1.4 -3.2, -5.4 -3.4, -5.4 0 C -5.4 3.4, -1.4 3.2, 0 0 C 1.4 -3.2, 5.4 -3.4, 5.4 0 C 5.4 3.4, 1.4 3.2, 0 0 Z"
          strokeWidth="1.45"
        />
      ) : key.includes('deepseek') ? (
        /* Stylized wave / whale tail */
        <>
          <path d="M -5.4 1.6 C -3.8 -3.4, 2.6 -3.8, 5.4 0.8 C 3.4 4.2, -2.4 4.4, -5.4 1.6 Z" strokeWidth="1.35" />
          <circle cx="1.8" cy="-0.4" r="0.85" fill={color} stroke="none" />
          <path d="M -5.4 1.6 L -6.6 -1.0 M -5.4 1.6 L -6.4 3.4" strokeWidth="1.2" />
        </>
      ) : key.includes('alibaba') || key.includes('qwen') ? (
        /* Geometric hex-Q */
        <>
          <polygon points="0,-5.3 4.6,-2.6 4.6,2.6 0,5.3 -4.6,2.6 -4.6,-2.6" strokeWidth="1.4" />
          <line x1="1.2" y1="1.4" x2="5.4" y2="5.2" strokeWidth="1.55" />
        </>
      ) : key.includes('mistral') ? (
        /* Stepped pixel-M mark */
        <g fill={color} stroke="none">
          <rect x="-5.4" y="-4.6" width="2.2" height="9.2" />
          <rect x="3.2" y="-4.6" width="2.2" height="9.2" />
          <rect x="-3.2" y="-2.4" width="2.2" height="2.2" />
          <rect x="1.0" y="-2.4" width="2.2" height="2.2" />
          <rect x="-1.1" y="-0.2" width="2.2" height="2.6" />
        </g>
      ) : key.includes('moonshot') || key.includes('kimi') ? (
        /* Crescent moon + north star spark */
        <>
          <path
            d="M 1.8 -5.0 A 5.2 5.2 0 1 0 5.0 2.4 A 3.9 3.9 0 1 1 1.8 -5.0 Z"
            fill={color}
            stroke="none"
          />
          <circle cx="3.6" cy="-3.2" r="1.05" fill={color} stroke="none" />
        </>
      ) : key.includes('z.ai') || key.includes('zhipu') || key.includes('glm') ? (
        /* Crisp geometric Z */
        <path d="M -4.2 -4.4 L 4.4 -4.4 L -4.4 4.4 L 4.4 4.4" strokeWidth="1.7" />
      ) : key.includes('thinking') || key.includes('inkling') ? (
        /* Ink drop with inner ring */
        <>
          <path
            d="M 0 -5.6 C 2.4 -2.2, 4.4 0.1, 4.4 2.1 A 4.4 4.4 0 1 1 -4.4 2.1 C -4.4 0.1, -2.4 -2.2, 0 -5.6 Z"
            strokeWidth="1.45"
          />
          <circle cx="0" cy="2.0" r="1.25" fill={color} stroke="none" />
        </>
      ) : (
        <text
          x="0"
          y="3.5"
          textAnchor="middle"
          fontSize="9.5"
          fontWeight="700"
          fill={color}
          stroke="none"
        >
          {lab.slice(0, 1).toUpperCase()}
        </text>
      )}
    </g>
  );
}

interface LabBadgeProps {
  lab: string;
  openWeights: boolean;
  size?: number;
  className?: string;
}

/** The badge drawn inside an existing SVG, centred at (cx, cy): filled ink for closed weights, hollow for open. */
export function LabBadgeShape({
  lab,
  openWeights,
  cx,
  cy,
  r = 10.5,
}: {
  lab: string;
  openWeights: boolean;
  cx: number;
  cy: number;
  r?: number;
}) {
  return (
    <g transform={`translate(${cx} ${cy})`} aria-hidden="true">
      <circle
        cx="0"
        cy="0"
        r={openWeights ? r - 0.5 : r}
        fill={openWeights ? C.paper : C.ink}
        stroke={C.ink}
        strokeWidth={openWeights ? 1.75 : 1}
      />
      <LabGlyph lab={lab} color={openWeights ? C.ink : C.paper} scale={(0.92 * r) / 10.5} />
    </g>
  );
}

/** Standalone inline circular lab badge (filled ink for closed, hollow for open). */
export function LabBadge({ lab, openWeights, size = 24, className = '' }: LabBadgeProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-12 -12 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <LabBadgeShape lab={lab} openWeights={openWeights} cx={0} cy={0} />
    </svg>
  );
}

/** A model's name with its lab mark in front, for table cells and lists. */
export function ModelWithMark({ model, children }: { model: { lab: string; open_weights: boolean; name: string }; children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LabBadge lab={model.lab} openWeights={model.open_weights} size={20} />
      {children ?? model.name}
    </span>
  );
}
