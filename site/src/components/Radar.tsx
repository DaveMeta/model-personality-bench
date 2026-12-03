/**
 * Radar of one model's ten scores, drawn at the container's real pixel width so labels never scale down.
 *
 * - `abs`: centre = the data floor (lowest score in the payload, rounded down like the heatmap ramp), rim = 100.
 *   Rings at thirds, the median model as a dashed polygon.
 * - `dev`: difference from the median model. The dashed ring is the median; the rim is +RADAR.devSpan points,
 *   the centre −RADAR.devSpan.
 * Axis order is payload order, clockwise from the top. The model is always teal, never coral (manual §6).
 */
import { useState } from 'react';
import type { AxisConfig, ModelProfile } from '../types';
import { DISPLAY } from '../config';
import { fieldMedians, rampFloor } from '../utils/analytics';
import { AxisTipBody, FloatingTip, useElementWidth } from './ui';

export const RADAR = {
  /** Points above or below the median model that reach the rim or the centre in `dev` mode. */
  devSpan: 30,
  labelSize: 14,
  labelGap: 10,
  labelFont: '"Instrument Sans Variable", "Instrument Sans", system-ui, sans-serif',
  grid: '#d6d0c5',
  medianStroke: '#8a847b',
  label: '#3d3a36',
  labelStrong: '#151311',
  model: DISPLAY.colors.accent,
} as const;

export type RadarMode = 'abs' | 'dev';

interface RadarProps {
  model: ModelProfile;
  models: ModelProfile[];
  axes: AxisConfig[];
  mode: RadarMode;
  /** Axis labels with the score (abs pages). Tiles leave them off. */
  labels?: boolean;
  /** Largest diameter to draw; the radar shrinks to fit narrower containers. */
  maxSize?: number;
  strokeWidth?: number;
  title?: string;
}

export function Radar({ model, models, axes, mode, labels = false, maxSize = 520, strokeWidth = 2, title }: RadarProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(maxSize);
  const [tip, setTip] = useState<{ axis: AxisConfig; rect: DOMRect } | null>(null);
  const meds = fieldMedians(models, axes);
  const floor = rampFloor(models);
  const n = axes.length;

  const fs = RADAR.labelSize;
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const padY = labels ? fs * 2 + 18 : 4;
  const w = Math.max(120, Math.min(width, labels ? width : maxSize + 8));
  // Largest radius at which every label, at its own angle, still fits inside the box (labels never shrink).
  let r = maxSize / 2;
  if (labels) {
    axes.forEach((a, i) => {
      const c = Math.abs(Math.cos(angle(i)));
      const lw = labelWidth(a.short_name, fs) + 4;
      if (c < 0.2) return;
      r = Math.min(r, (w / 2 - lw) / c - RADAR.labelGap);
    });
  } else {
    r = Math.min(r, w / 2 - 4);
  }
  r = Math.max(30, r);
  const h = Math.round(2 * r + padY * 2);
  const cx = w / 2;
  const cy = h / 2;

  const frac = (axis: AxisConfig, v: number) =>
    mode === 'dev'
      ? Math.max(0, Math.min(1, 0.5 + (v - meds[axis.id]) / (2 * RADAR.devSpan)))
      : Math.max(0, Math.min(1, (v - floor) / Math.max(1, 100 - floor)));
  const pt = (i: number, f: number): [number, number] => [cx + Math.cos(angle(i)) * r * f, cy + Math.sin(angle(i)) * r * f];
  const poly = (fracs: number[]) => fracs.map((f, i) => pt(i, f).map((c) => c.toFixed(1)).join(',')).join(' ');

  const scored = axes.map((a) => model.axes[a.id]?.mean);
  const modelFracs = axes.map((a, i) => (scored[i] === undefined ? (mode === 'dev' ? 0.5 : 0) : frac(a, scored[i] as number)));
  const rings = mode === 'dev' ? [0.5, 1] : [1 / 3, 2 / 3, 1];

  const desc =
    title ??
    `${model.name}: ${axes
      .map((a, i) => `${a.short_name} ${scored[i] === undefined ? 'not measured' : Math.round(scored[i] as number)}`)
      .join(', ')}`;

  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={desc} className="mx-auto block overflow-visible">
        {rings.map((f) => {
          const median = mode === 'dev' && f === 0.5;
          return (
            <polygon
              key={f}
              points={poly(axes.map(() => f))}
              fill="none"
              stroke={median ? RADAR.medianStroke : RADAR.grid}
              strokeWidth={median ? 1.2 : 1}
              strokeDasharray={median ? '3 3' : undefined}
            />
          );
        })}
        {labels &&
          axes.map((a, i) => {
            const [x, y] = pt(i, 1);
            return <line key={a.id} x1={cx} y1={cy} x2={x} y2={y} stroke={RADAR.grid} strokeWidth={0.75} />;
          })}
        {mode === 'abs' && (
          <polygon
            points={poly(axes.map((a) => (Number.isFinite(meds[a.id]) ? frac(a, meds[a.id]) : 0)))}
            fill="none"
            stroke={RADAR.medianStroke}
            strokeWidth={1.3}
            strokeDasharray="4 4"
          />
        )}
        <polygon
          points={poly(modelFracs)}
          fill={RADAR.model}
          fillOpacity={0.16}
          stroke={RADAR.model}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {labels &&
          modelFracs.map((f, i) => {
            const [x, y] = pt(i, f);
            return <circle key={axes[i].id} cx={x} cy={y} r={3.4} fill={RADAR.model} />;
          })}
        {labels &&
          axes.map((a, i) => {
            const g = angle(i);
            const cos = Math.cos(g);
            const sin = Math.sin(g);
            const x = cx + cos * (r + RADAR.labelGap);
            const y = cy + sin * (r + RADAR.labelGap);
            const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
            // Two lines: name, then the score. Shift the block so it sits outside the rim.
            const top = sin < -0.5 ? y - fs * 2 - 2 : sin > 0.5 ? y + 4 : y - fs + 2;
            const v = scored[i];
            return (
              <text
                key={a.id}
                x={x}
                y={top}
                textAnchor={anchor}
                fontSize={fs}
                fill={RADAR.label}
                tabIndex={0}
                className="cursor-help outline-none"
                onMouseEnter={(e) => setTip({ axis: a, rect: e.currentTarget.getBoundingClientRect() })}
                onMouseLeave={() => setTip(null)}
                onFocus={(e) => setTip({ axis: a, rect: e.currentTarget.getBoundingClientRect() })}
                onBlur={() => setTip(null)}
              >
                <tspan x={x} dy={fs}>
                  {a.short_name}
                </tspan>
                <tspan x={x} dy={fs + 2} fontWeight={700} fill={RADAR.labelStrong} className="num">
                  {v === undefined ? '–' : Math.round(v)}
                </tspan>
              </text>
            );
          })}
      </svg>
      {tip && (
        <FloatingTip rect={tip.rect} width={310}>
          <AxisTipBody axis={tip.axis} />
        </FloatingTip>
      )}
    </div>
  );
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Rendered width of a label in the page font. */
function labelWidth(text: string, size: number): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) throw new Error('canvas is unavailable');
  measureCtx.font = `${size}px ${RADAR.labelFont}`;
  return measureCtx.measureText(text).width;
}

/** One line under an abs radar saying what the centre and rim mean. */
export function radarAbsNote(models: ModelProfile[]): string {
  return `Centre = ${rampFloor(models)} · edge = 100 · dashed = median model`;
}
