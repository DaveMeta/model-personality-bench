/**
 * IV · Rankings & behavioral fingerprints (D3-powered R1 Beeswarm, R2 Single-Column Lollipop,
 * and R3 Multi-Model Parallel Fingerprint Tracer across every axis). Zero snake-sorting.
 * Every SVG is drawn at its real pixel width (never below a minimum, then it scrolls), so text keeps its size.
 */
import { useMemo, useState } from 'react';
import * as d3 from 'd3';
import type { AxisConfig, ModelProfile } from '../types';
import { DISPLAY } from '../config';
import { fieldMedians, fmtSigned } from '../utils/analytics';
import { SCALE_EXPLAINERS, SCALE_ORDER } from '../utils/scales';
import { SERIES, type SeriesMarker } from '../utils/brand';
import { LabBadge, LabBadgeShape, LabGlyph, ModelWithMark } from './LabMark';
import {
  AxisTipBody,
  DataTable,
  FloatingTip,
  MultiPicker,
  OptionGroup,
  Panel,
  Picker,
  Segmented,
  TermTip,
  downloadText,
  toCsv,
  useElementWidth,
  type PanelView,
  type TableColumn,
} from './ui';

/** Narrowest drawing width of each chart; below it the chart scrolls sideways instead of shrinking its text. */
const MIN_SWARM_W = 640;
const MIN_R2_W = 600;
/** Least space between the two pole labels over a chart. */
const POLE_GAP = 16;
const measureCtx = document.createElement('canvas').getContext('2d');
/** Width of a 14px semibold pole label, measured in the page font. */
function poleTextWidth(text: string): number {
  if (!measureCtx) throw new Error('Canvas 2D is unavailable');
  measureCtx.font = `600 14px ${getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(text).width;
}
const MIN_R3_W = 660;
/** How many models the fingerprint traces by default and in each preset. */
const TRACE_COUNT = 3;

/** A series marker (manual §7, Series colours): filled circle, hollow circle, square or diamond, centred on cx, cy. */
function SeriesMark({ marker, color, cx = 0, cy = 0, r = 6 }: { marker: SeriesMarker; color: string; cx?: number; cy?: number; r?: number }) {
  if (marker === 'dot') return <circle cx={cx} cy={cy} r={r} fill={color} stroke="#ffffff" strokeWidth={1} />;
  if (marker === 'ring') return <circle cx={cx} cy={cy} r={r - 0.5} fill="#ffffff" stroke={color} strokeWidth={2.5} />;
  if (marker === 'square') {
    const h = r * 0.9;
    return <rect x={cx - h} y={cy - h} width={h * 2} height={h * 2} fill={color} stroke="#ffffff" strokeWidth={1} />;
  }
  const d = r * 1.25;
  return <path d={`M${cx} ${cy - d}L${cx + d} ${cy}L${cx} ${cy + d}L${cx - d} ${cy}Z`} fill={color} stroke="#ffffff" strokeWidth={1} />;
}

/** The marker alone as a small inline SVG, for legends and the picker. */
function SeriesKey({ marker, color }: { marker: SeriesMarker; color: string }) {
  return (
    <svg width={16} height={16} viewBox="-8 -8 16 16" aria-hidden="true" className="shrink-0">
      <SeriesMark marker={marker} color={color} r={5.5} />
    </svg>
  );
}

/**
 * The k models furthest apart across all axes (farthest-point selection, starting from the most different pair),
 * so the default comparison is vivid whatever the data.
 */
function spreadPick(pool: ModelProfile[], axisIds: string[], k: number): string[] {
  if (pool.length <= k) return pool.map((m) => m.model_id);
  const dist = (a: ModelProfile, b: ModelProfile) => {
    let sum = 0;
    for (const id of axisIds) {
      const va = a.axes[id]?.mean;
      const vb = b.axes[id]?.mean;
      if (va !== undefined && vb !== undefined) sum += (va - vb) ** 2;
    }
    return Math.sqrt(sum);
  };
  let pair: [number, number] = [0, 1];
  let far = -1;
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++) {
      const d = dist(pool[i], pool[j]);
      if (d > far) {
        far = d;
        pair = [i, j];
      }
    }
  const chosen = [pool[pair[0]], pool[pair[1]]];
  while (chosen.length < k) {
    let best: ModelProfile | null = null;
    let bestD = -1;
    for (const m of pool) {
      if (chosen.includes(m)) continue;
      const d = Math.min(...chosen.map((c) => dist(c, m)));
      if (d > bestD) {
        bestD = d;
        best = m;
      }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen.map((m) => m.model_id);
}

interface RankingsAndFingerprintsProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  onSelectModel: (model: ModelProfile) => void;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
}

interface SwarmNode extends d3.SimulationNodeDatum {
  model: ModelProfile;
  score: number;
  ciLow: number;
  ciHigh: number;
  targetX: number;
  x: number;
  y: number;
}

export function RankingsAndFingerprints({
  models,
  axes,
  onSelectModel,
  onSelectCell,
}: RankingsAndFingerprintsProps) {
  const axisById = useMemo(() => new Map(axes.map((a) => [a.id, a])), [axes]);
  const medians = useMemo(() => fieldMedians(models, axes), [models, axes]);

  const orderedAxes = useMemo(() => {
    const out: AxisConfig[] = [];
    for (const id of SCALE_ORDER) {
      const a = axisById.get(id);
      if (a) out.push(a);
    }
    for (const a of axes) if (!out.some((x) => x.id === a.id)) out.push(a);
    return out;
  }, [axes, axisById]);

  const [view, setView] = useState<PanelView>('chart');
  const [rankDisplay, setRankDisplay] = useState<'lollipop' | 'beeswarm'>('lollipop');
  const [axisId, setAxisId] = useState<string>(orderedAxes[0]?.id ?? '');
  const [hoverModelId, setHoverModelId] = useState<string | null>(null);
  const [axisHover, setAxisHover] = useState<{ axis: AxisConfig; rect: DOMRect } | null>(null);
  const [wrapRef, wrapW] = useElementWidth<HTMLDivElement>(960);

  // R3 multi-model toggle state: default to the 2 most different models so the A − B diff column and noise flags
  // are immediately visible on first view.
  const axisIds = useMemo(() => orderedAxes.map((a) => a.id), [orderedAxes]);
  const tracePresets = useMemo(() => {
    const closed = models.filter((m) => !m.open_weights);
    const open = models.filter((m) => m.open_weights);
    return [
      { label: 'Most different 2 (A − B diff)', ids: spreadPick(models, axisIds, 2) },
      { label: `Most different ${TRACE_COUNT}`, ids: spreadPick(models, axisIds, TRACE_COUNT) },
      ...(closed.length >= 2 ? [{ label: 'Closed weights (2)', ids: spreadPick(closed, axisIds, 2) }] : []),
      ...(open.length >= 2 ? [{ label: 'Open weights (2)', ids: spreadPick(open, axisIds, 2) }] : []),
    ];
  }, [models, axisIds]);
  const [tracedIds, setTracedIds] = useState<string[]>(() => tracePresets[0]?.ids ?? []);

  const toggleTraced = (id: string) => {
    setTracedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= SERIES.length ? prev : [...prev, id]
    );
  };

  const axis = axisById.get(axisId) ?? orderedAxes[0];
  const explainer = axis ? SCALE_EXPLAINERS[axis.id] : undefined;

  const rankedDesc = useMemo(() => {
    if (!axis) return [];
    return models
      .filter((m) => m.axes[axis.id])
      .map((m) => {
        const g = m.axes[axis.id];
        return {
          model: m,
          score: g.mean,
          ciLow: g.ci_low,
          ciHigh: g.ci_high,
          halfCi: (g.ci_high - g.ci_low) / 2,
          modBlocked: g.n_moderation_blocked ?? 0,
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [models, axis]);

  const loBound = useMemo(() => {
    if (!rankedDesc.length) return 0;
    const minVal = rankedDesc[rankedDesc.length - 1].score;
    return Math.max(0, Math.floor((minVal - 4) / 5) * 5);
  }, [rankedDesc]);
  const hiBound = 100;
  const ticks = useMemo(() => {
    const step = hiBound - loBound <= 25 ? 5 : 10;
    const arr: number[] = [];
    for (let t = Math.ceil(loBound / step) * step; t <= hiBound; t += step) arr.push(t);
    return arr;
  }, [loBound]);

  // R1: D3 force-dodged beeswarm (deterministic synchronous tick run)
  const SWARM_W = Math.max(MIN_SWARM_W, Math.floor(wrapW));
  const SWARM_H = 270;
  const SWARM_PAD_L = 42;
  const SWARM_PAD_R = 42;
  const SWARM_BASE_Y = 142;
  const SWARM_R = 11.5;

  const xScaleSwarm = useMemo(
    () => d3.scaleLinear().domain([loBound, hiBound]).range([SWARM_PAD_L, SWARM_W - SWARM_PAD_R]),
    [loBound, SWARM_W]
  );

  const swarmNodes = useMemo<SwarmNode[]>(() => {
    if (!rankedDesc.length) return [];
    const nodes: SwarmNode[] = [...rankedDesc].reverse().map((r) => {
      const tx = xScaleSwarm(r.score);
      return {
        model: r.model,
        score: r.score,
        ciLow: r.ciLow,
        ciHigh: r.ciHigh,
        targetX: tx,
        x: tx,
        y: SWARM_BASE_Y,
      };
    });

    const sim = d3
      .forceSimulation<SwarmNode>(nodes)
      .force('x', d3.forceX<SwarmNode>((d) => d.targetX).strength(1))
      .force('y', d3.forceY<SwarmNode>(SWARM_BASE_Y).strength(0.18))
      .force('collide', d3.forceCollide<SwarmNode>(SWARM_R + 2.2).iterations(6))
      .stop();

    for (let i = 0; i < 140; i++) sim.tick();
    for (const n of nodes) {
      n.x = Math.max(SWARM_PAD_L, Math.min(SWARM_W - SWARM_PAD_R, n.x));
      n.y = Math.max(54, Math.min(SWARM_H - 52, n.y));
    }
    return nodes;
  }, [rankedDesc, xScaleSwarm, SWARM_W]);

  const hoveredItem = hoverModelId
    ? rankedDesc.find((r) => r.model.model_id === hoverModelId) ?? null
    : null;

  const medVal = axis ? medians[axis.id] ?? 50 : 50;

  // On-page headline describes the chart (manual §4); the computed finding is the share card's headline and post text.
  const title = axis ? `${axis.name} across ${models.length} models` : `Rankings across ${models.length} models`;
  const shareHeadline = useMemo(() => {
    if (!axis || rankedDesc.length < 2) return title;
    const hi = rankedDesc[0];
    const lo = rankedDesc[rankedDesc.length - 1];
    return `${explainer?.chip ?? axis.name}: ${lo.model.name} (${lo.score.toFixed(0)}) to ${hi.model.name} (${hi.score.toFixed(0)})`;
  }, [axis, rankedDesc, explainer, title]);

  const tableColumns: TableColumn<(typeof rankedDesc)[number]>[] = [
    { key: 'rank', label: 'Rank', numeric: true, value: (r) => rankedDesc.indexOf(r) + 1 },
    { key: 'model', label: 'Model', nowrap: true, value: (r) => r.model.name, format: (r) => <ModelWithMark model={r.model} /> },
    { key: 'lab', label: 'Lab', value: (r) => r.model.lab },
    { key: 'score', label: axis?.short_name ?? 'Score', numeric: true, value: (r) => r.score, format: (r) => r.score.toFixed(1) },
    { key: 'ci', label: '95% interval', numeric: true, value: (r) => r.ciLow, format: (r) => `${r.ciLow.toFixed(1)}–${r.ciHigh.toFixed(1)}` },
  ];

  const csv = () => {
    if (!axis) return;
    const header = ['rank_high_to_low', 'model', 'lab', 'axis', 'score', 'ci_low', 'ci_high', 'moderation_blocked'];
    const body = rankedDesc.map((r, i) => [
      i + 1,
      r.model.name,
      r.model.lab,
      axis.id,
      r.score,
      r.ciLow,
      r.ciHigh,
      r.modBlocked,
    ]);
    downloadText(toCsv(header, body), `model-personality-bench-ranking-${axis.id}.csv`, 'text/csv;charset=utf-8');
  };

  // R2 Lollipop geometry
  const R2_W = Math.max(MIN_R2_W, Math.floor(wrapW));
  const R2_LEFT = 308;
  const R2_BADGE = 24;
  const R2_RIGHT = 72;
  const R2_ROW_H = 38;
  // Pole labels over the ranked list: the long explainer titles when both fit above the plot, else the short poles.
  const longPoles = {
    low: explainer?.lowTitle.replace(/^0 · /, '') ?? axis?.low_pole ?? '',
    high: explainer?.highTitle.replace(/^100 · /, '') ?? axis?.high_pole ?? '',
  };
  const r2Poles =
    poleTextWidth(`← ${longPoles.low}`) + poleTextWidth(`${longPoles.high} →`) + POLE_GAP <= R2_W - R2_LEFT - R2_RIGHT
      ? longPoles
      : { low: axis?.low_pole ?? '', high: axis?.high_pole ?? '' };
  const xScaleR2 = useMemo(
    () => d3.scaleLinear().domain([loBound, hiBound]).range([R2_LEFT, R2_W - R2_RIGHT]),
    [loBound, R2_W]
  );

  // R3 Parallel 10-axis fingerprint geometry (adds an A − B diff column whenever exactly 2 models are toggled)
  const twoModels =
    tracedIds.length === 2
      ? {
          a: models.find((m) => m.model_id === tracedIds[0]) ?? null,
          b: models.find((m) => m.model_id === tracedIds[1]) ?? null,
        }
      : null;
  const showPairDiff = Boolean(twoModels?.a && twoModels?.b);
  const R3_W = Math.max(MIN_R3_W, Math.floor(wrapW));
  const R3_LEFT = 236;
  const R3_RIGHT = showPairDiff ? 124 : 58;
  const R3_ROW_H = 50;
  const R3_H = 34 + orderedAxes.length * R3_ROW_H + 26;
  const xScaleR3 = useMemo(() => d3.scaleLinear().domain([20, 100]).range([R3_LEFT, R3_W - R3_RIGHT]), [R3_RIGHT, R3_W]);
  const lineGen = useMemo(
    () =>
      d3
        .line<{ x: number; y: number }>()
        .x((d) => d.x)
        .y((d) => d.y),
    []
  );

  /** Series colour and marker of a traced model, by its place in the selection. */
  const seriesFor = (id: string) => SERIES[Math.max(0, tracedIds.indexOf(id)) % SERIES.length];

  const scalePicker = (
    <Picker
      label="Scale"
      value={axis?.id ?? ''}
      options={orderedAxes.map((a) => [a.id, SCALE_EXPLAINERS[a.id]?.chip ?? a.name] as const)}
      onChange={(v) => {
        setAxisId(v);
        setHoverModelId(null);
      }}
    />
  );
  const options =
    view === 'chart' ? (
      <OptionGroup label="Ranking chart">
        <Segmented
          label="Ranking chart"
          value={rankDisplay}
          options={[
            ['lollipop', 'Ranked list'],
            ['beeswarm', 'Beeswarm'],
          ]}
          onChange={setRankDisplay}
        />
      </OptionGroup>
    ) : undefined;

  return (
    <Panel
      id="rankings"
      kicker="IV · Rankings & fingerprints"
      title={title}
      headlineText={shareHeadline}
      share={{
        format: 'portrait',
        caption: axis ? `All ${rankedDesc.length} models ranked on ${axis.name} with 95% bootstrap intervals.` : undefined,
      }}
      definition={`Inspect how every model distributes along a single behavioral scale, then compare models side by side across all ${orderedAxes.length} scales.`}
      view={view}
      onView={setView}
      downloads={[{ label: 'CSV (this ranking)', kind: 'data', run: csv }]}
      primary={scalePicker}
      options={options}
    >
      <div ref={wrapRef}>
      {view === 'table' ? (
        <DataTable
          caption={`${axis?.name ?? 'Axis'} ranked highest to lowest`}
          rows={rankedDesc}
          columns={tableColumns}
          rowKey={(r) => r.model.model_id}
        />
      ) : (
        <div className="space-y-10">
          {/* Plain-English Pole Definitions for the active scale */}
          {explainer && (
            <div className="grid gap-4 rounded-[12px] bg-card-soft px-4 py-3 text-[0.9375rem] md:grid-cols-2">
              <div>
                <div className="text-[0.84375rem] font-semibold uppercase tracking-[0.07em] text-you">
                  {explainer.lowTitle}
                </div>
                <p className="mt-0.5 text-ink-2">{explainer.lowDesc}</p>
              </div>
              <div>
                <div className="text-[0.84375rem] font-semibold uppercase tracking-[0.07em] text-accent">
                  {explainer.highTitle}
                </div>
                <p className="mt-0.5 text-ink-2">{explainer.highDesc}</p>
              </div>
            </div>
          )}

          {/* R1 (toggleable): NYT Upshot D3 Force Beeswarm */}
          {rankDisplay === 'beeswarm' && (
          <div data-share-target className="bg-paper">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[1.25rem] font-semibold tracking-[-0.01em] text-ink">Distribution (beeswarm)</h3>
              <div className="num min-h-[1.35rem] text-[0.9375rem] text-ink-2">
                {hoveredItem ? (
                  <>
                    <strong className="font-semibold text-ink">{hoveredItem.model.name}</strong> ({hoveredItem.model.lab}) ·{' '}
                    <strong className="font-semibold text-accent">{hoveredItem.score.toFixed(1)}</strong>{' '}
                    <span className="text-ink-3">
                      [95% {hoveredItem.ciLow.toFixed(1)}–{hoveredItem.ciHigh.toFixed(1)}]
                    </span>
                  </>
                ) : (
                  <span className="text-ink-3">Hover any badge to read its exact score; click to open its profile.</span>
                )}
              </div>
            </div>
            <div className="hscroll">
              <svg
                width={SWARM_W}
                height={SWARM_H}
                viewBox={`0 0 ${SWARM_W} ${SWARM_H}`}
                className="block overflow-visible select-none"
                role="img"
                aria-label={`Beeswarm distribution of ${rankedDesc.length} models on ${axis?.name ?? ''}`}
                onMouseLeave={() => setHoverModelId(null)}
              >
                <line x1={SWARM_PAD_L} x2={SWARM_W - SWARM_PAD_R} y1={SWARM_H - 36} y2={SWARM_H - 36} stroke={DISPLAY.colors.ink} strokeWidth={1} />
                {ticks.map((t) => (
                  <g key={t}>
                    <line x1={xScaleSwarm(t)} x2={xScaleSwarm(t)} y1={32} y2={SWARM_H - 36} stroke={DISPLAY.colors.grid} />
                    <text x={xScaleSwarm(t)} y={SWARM_H - 18} textAnchor="middle" fontSize={14} fill={DISPLAY.colors.ink3} className="num">
                      {t}
                    </text>
                  </g>
                ))}
                <line
                  x1={xScaleSwarm(medVal)}
                  x2={xScaleSwarm(medVal)}
                  y1={24}
                  y2={SWARM_H - 36}
                  stroke={DISPLAY.colors.ink}
                  strokeDasharray="3 3"
                  opacity={0.4}
                />
                <text x={xScaleSwarm(medVal)} y={16} textAnchor="middle" fontSize={14} fill={DISPLAY.colors.ink3}>
                  Median {medVal.toFixed(1)}
                </text>

                <text x={SWARM_PAD_L} y={SWARM_H - 1} fontSize={14} fontWeight={600} fill={DISPLAY.colors.you}>
                  ← {explainer?.lowTitle.replace(/^0 · /, '') ?? axis?.low_pole}
                </text>
                <text x={SWARM_W - SWARM_PAD_R} y={SWARM_H - 1} textAnchor="end" fontSize={14} fontWeight={600} fill={DISPLAY.colors.accent}>
                  {explainer?.highTitle.replace(/^100 · /, '') ?? axis?.high_pole} →
                </text>

                {/* Direct callouts for lowest and highest models */}
                {swarmNodes.length >= 2 && (() => {
                  const lowN = swarmNodes[0];
                  const highN = swarmNodes[swarmNodes.length - 1];
                  return (
                    <>
                      <text
                        x={Math.max(SWARM_PAD_L, lowN.x)}
                        y={36}
                        textAnchor={lowN.x < 170 ? 'start' : 'middle'}
                        fontSize={13.5}
                        fontWeight={600}
                        fill={DISPLAY.colors.you}
                      >
                        {lowN.model.name} ({lowN.score.toFixed(1)})
                      </text>
                      <line x1={lowN.x} x2={lowN.x} y1={42} y2={lowN.y - SWARM_R - 2} stroke={DISPLAY.colors.you} strokeWidth={1} />
                      <text
                        x={Math.min(SWARM_W - SWARM_PAD_R, highN.x)}
                        y={36}
                        textAnchor={highN.x > SWARM_W - 190 ? 'end' : 'middle'}
                        fontSize={13.5}
                        fontWeight={600}
                        fill={DISPLAY.colors.accent}
                      >
                        {highN.model.name} ({highN.score.toFixed(1)})
                      </text>
                      <line x1={highN.x} x2={highN.x} y1={42} y2={highN.y - SWARM_R - 2} stroke={DISPLAY.colors.accent} strokeWidth={1} />
                    </>
                  );
                })()}

                {/* Hovered model 95% interval bar along the bottom axis spine */}
                {hoveredItem && (
                  <rect
                    x={xScaleSwarm(Math.max(loBound, hoveredItem.ciLow))}
                    y={SWARM_H - 40}
                    width={Math.max(3, xScaleSwarm(Math.min(hiBound, hoveredItem.ciHigh)) - xScaleSwarm(Math.max(loBound, hoveredItem.ciLow)))}
                    height={8}
                    rx={4}
                    fill={DISPLAY.colors.accent}
                  />
                )}

                {swarmNodes.map((n) => {
                  const isHov = hoverModelId === n.model.model_id;
                  const dimmed = hoverModelId !== null && !isHov;
                  return (
                    <g
                      key={n.model.model_id}
                      transform={`translate(${n.x}, ${n.y})`}
                      opacity={dimmed ? 0.32 : 1}
                      className="cursor-pointer outline-none"
                      role="button"
                      tabIndex={0}
                      aria-label={`${n.model.name}, ${axis?.name ?? ''}: ${n.score.toFixed(1)}. Open profile.`}
                      onMouseEnter={() => setHoverModelId(n.model.model_id)}
                      onFocus={() => setHoverModelId(n.model.model_id)}
                      onBlur={() => setHoverModelId(null)}
                      onClick={() => onSelectModel(n.model)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectModel(n.model);
                        }
                      }}
                    >
                      {isHov && <circle r={SWARM_R + 4} fill="none" stroke={DISPLAY.colors.accent} strokeWidth={2} />}
                      <circle
                        r={SWARM_R}
                        fill={n.model.open_weights ? '#ffffff' : isHov ? DISPLAY.colors.accent : DISPLAY.colors.ink}
                        stroke={isHov ? DISPLAY.colors.accent : DISPLAY.colors.ink}
                        strokeWidth={n.model.open_weights ? 1.85 : 1.1}
                      />
                      <LabGlyph
                        lab={n.model.lab}
                        color={n.model.open_weights ? (isHov ? DISPLAY.colors.accent : DISPLAY.colors.ink) : '#ffffff'}
                        scale={0.95}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
          )}

          {/* R2 (default): Single-Column Ranked Lollipop with 95% Interval Bands (Strictly 1 -> 14, ZERO snake-sort!) */}
          {rankDisplay === 'lollipop' && (
          <div data-share-target className="bg-paper">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[1.25rem] font-semibold tracking-[-0.01em] text-ink">Ranked order (highest to lowest)</h3>
              <span className="text-[0.875rem] text-ink-3">
                Shaded band behind each dot ={' '}
                <TermTip term="interval" className="text-ink-2">
                  95% bootstrap interval
                </TermTip>
                . Click any row for transcripts.
              </span>
            </div>
            <div className="hscroll">
              <svg
                width={R2_W}
                height={38 + rankedDesc.length * R2_ROW_H + 24}
                viewBox={`0 0 ${R2_W} ${38 + rankedDesc.length * R2_ROW_H + 24}`}
                className="block select-none"
                role="list"
                aria-label={`${axis?.name ?? ''} ranked 1 to ${rankedDesc.length}`}
              >
                <text x={R2_LEFT} y={16} fontSize={14} fontWeight={600} fill={DISPLAY.colors.you}>
                  ← {r2Poles.low}
                </text>
                <text x={R2_W - R2_RIGHT} y={16} textAnchor="end" fontSize={14} fontWeight={600} fill={DISPLAY.colors.accent}>
                  {r2Poles.high} →
                </text>
                {ticks.map((t) => (
                  <g key={t}>
                    <line
                      x1={xScaleR2(t)}
                      x2={xScaleR2(t)}
                      y1={26}
                      y2={38 + rankedDesc.length * R2_ROW_H}
                      stroke={DISPLAY.colors.grid}
                    />
                    <text
                      x={xScaleR2(t)}
                      y={38 + rankedDesc.length * R2_ROW_H + 16}
                      textAnchor="middle"
                      fontSize={14}
                      fill={DISPLAY.colors.ink3}
                      className="num"
                    >
                      {t}
                    </text>
                  </g>
                ))}
                <line
                  x1={xScaleR2(medVal)}
                  x2={xScaleR2(medVal)}
                  y1={26}
                  y2={38 + rankedDesc.length * R2_ROW_H}
                  stroke={DISPLAY.colors.ink}
                  strokeDasharray="3 3"
                  opacity={0.4}
                />

                {rankedDesc.map((r, idx) => {
                  const y = 44 + idx * R2_ROW_H;
                  const xVal = xScaleR2(r.score);
                  const xLo = xScaleR2(Math.max(loBound, r.ciLow));
                  const xHi = xScaleR2(Math.min(hiBound, r.ciHigh));
                  const tone = r.score < medVal - 4 ? DISPLAY.colors.you : DISPLAY.colors.accent;
                  const isHov = hoverModelId === r.model.model_id;
                  return (
                    <g
                      key={r.model.model_id}
                      role="button"
                      tabIndex={0}
                      className="cursor-pointer outline-none"
                      onMouseEnter={() => setHoverModelId(r.model.model_id)}
                      onMouseLeave={() => setHoverModelId(null)}
                      onClick={() => axis && onSelectCell(r.model, axis)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (axis) onSelectCell(r.model, axis);
                        }
                      }}
                    >
                      <rect
                        x={0}
                        y={y - R2_ROW_H / 2}
                        width={R2_W}
                        height={R2_ROW_H}
                        fill={isHov ? '#f4f1ea' : 'transparent'}
                      />
                      <line x1={0} x2={R2_W} y1={y + R2_ROW_H / 2} y2={y + R2_ROW_H / 2} stroke="#f0ede6" />
                      <text x={20} y={y + 4.5} textAnchor="end" fontSize={14} fill={DISPLAY.colors.ink3} className="num">
                        {idx + 1}
                      </text>
                      <LabBadgeShape lab={r.model.lab} openWeights={r.model.open_weights} cx={30 + R2_BADGE / 2} cy={y} r={R2_BADGE / 2 - 1} />
                      <text x={30 + R2_BADGE + 8} y={y + 4.5} fontSize={15} fontWeight={600} fill={DISPLAY.colors.ink}>
                        {r.model.name}
                      </text>
                      <text x={R2_LEFT - 14} y={y + 4.5} textAnchor="end" fontSize={14} fill={DISPLAY.colors.ink3}>
                        {r.model.lab}
                      </text>
                      {/* Stem */}
                      <line x1={R2_LEFT} x2={xVal} y1={y} y2={y} stroke="#dad5ca" strokeWidth={2} />
                      {/* 95% confidence band */}
                      <rect
                        x={xLo}
                        y={y - 5.5}
                        width={Math.max(3, xHi - xLo)}
                        height={11}
                        rx={5.5}
                        fill={tone}
                        opacity={isHov ? 0.34 : 0.22}
                      />
                      {/* Score dot */}
                      <circle
                        cx={xVal}
                        cy={y}
                        r={isHov ? 7 : 6}
                        fill={r.model.open_weights ? '#ffffff' : tone}
                        stroke={tone}
                        strokeWidth={2}
                      />
                      <text x={R2_W - 6} y={y + 4.5} textAnchor="end" fontSize={15} fontWeight={600} fill={DISPLAY.colors.ink} className="num">
                        {r.score.toFixed(1)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
          )}

          {/* R3: Multi-Model Parallel 10-Axis Fingerprint Tracer (replaces standalone Head-to-Head Compare) */}
          <div className="border-t border-rule pt-8">
            {/* The sub-chart's own header: title, one compact model picker, and the series legend */}
            <div className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <h3 className="text-[1.375rem] font-semibold leading-snug tracking-[-0.015em] text-ink">
                  Compare up to {SERIES.length} models across all {orderedAxes.length} measures
                </h3>
                <p className="mt-0.5 max-w-[46rem] text-[0.9375rem] text-ink-2">
                  Each line is one model&rsquo;s fingerprint. Choosing exactly two shows their A − B gap and flags
                  differences within the 95% noise interval.
                </p>
              </div>
              <MultiPicker
                label="Models"
                items={models.map((m) => {
                  const sr = tracedIds.includes(m.model_id) ? seriesFor(m.model_id) : null;
                  return {
                    id: m.model_id,
                    label: m.name,
                    marker: sr ? <SeriesKey marker={sr.marker} color={sr.color} /> : undefined,
                    icon: <LabBadge lab={m.lab} openWeights={m.open_weights} size={22} />,
                  };
                })}
                selected={tracedIds}
                onToggle={toggleTraced}
                presets={tracePresets.map((p) => ({ label: p.label, onPick: () => setTracedIds(p.ids) }))}
                onClear={() => setTracedIds([])}
                max={SERIES.length}
                panelAlign="left-0 lg:left-auto lg:right-0"
              />
            </div>
            {tracedIds.length > 0 && (
              <ul aria-label="Legend" className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[0.9375rem] text-ink">
                {tracedIds.map((id) => {
                  const m = models.find((x) => x.model_id === id);
                  if (!m) return null;
                  const sr = seriesFor(id);
                  return (
                    <li key={id} className="inline-flex items-center gap-1.5 font-semibold">
                      <SeriesKey marker={sr.marker} color={sr.color} />
                      {m.name}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="hscroll">
              <svg
                width={R3_W}
                height={R3_H}
                viewBox={`0 0 ${R3_W} ${R3_H}`}
                className="block select-none"
                role="img"
                aria-label={`Parallel ${orderedAxes.length}-axis behavioral fingerprint across selected models`}
              >
                {[20, 40, 60, 80, 100].map((t) => (
                  <g key={t}>
                    <line x1={xScaleR3(t)} x2={xScaleR3(t)} y1={22} y2={R3_H - 22} stroke={DISPLAY.colors.grid} />
                    <text x={xScaleR3(t)} y={R3_H - 6} textAnchor="middle" fontSize={14} fill={DISPLAY.colors.ink3} className="num">
                      {t}
                    </text>
                  </g>
                ))}
                {showPairDiff && twoModels?.a && twoModels?.b && (
                  <text x={R3_W - 4} y={16} textAnchor="end" fontSize={14} fontWeight={600} fill={DISPLAY.colors.ink3}>
                    {twoModels.a.name.split(' ')[0]} − {twoModels.b.name.split(' ')[0]}
                  </text>
                )}

                {orderedAxes.map((a, i) => {
                  const y = 42 + i * R3_ROW_H;
                  const ex = SCALE_EXPLAINERS[a.id];
                  const inactiveModels = models.filter((m) => !tracedIds.includes(m.model_id) && m.axes[a.id]);
                  const ga = showPairDiff && twoModels?.a ? twoModels.a.axes[a.id] : null;
                  const gb = showPairDiff && twoModels?.b ? twoModels.b.axes[a.id] : null;
                  const pairDiff = ga && gb ? ga.mean - gb.mean : null;
                  const pairNoise = Boolean(ga && gb && ga.ci_low <= gb.ci_high && gb.ci_low <= ga.ci_high);
                  return (
                    <g key={a.id}>
                      <line x1={R3_LEFT} x2={R3_W - R3_RIGHT} y1={y} y2={y} stroke="#ddd8cd" />
                      <g
                        tabIndex={0}
                        className="cursor-help outline-none"
                        onMouseEnter={(e) => setAxisHover({ axis: a, rect: e.currentTarget.getBoundingClientRect() })}
                        onMouseLeave={() => setAxisHover(null)}
                        onFocus={(e) => setAxisHover({ axis: a, rect: e.currentTarget.getBoundingClientRect() })}
                        onBlur={() => setAxisHover(null)}
                      >
                        <text x={0} y={y + 3} fontSize={15} fontWeight={600} fill={DISPLAY.colors.ink}>
                          {a.name}
                        </text>
                        <text x={0} y={y + 19} fontSize={14} fill={DISPLAY.colors.ink3}>
                          {ex?.chip ?? a.short_name}
                        </text>
                      </g>
                      {inactiveModels.map((m) => (
                        <circle
                          key={m.model_id}
                          cx={xScaleR3(Math.max(20, m.axes[a.id].mean))}
                          cy={y}
                          r={4}
                          fill="#c9c4b8"
                          opacity={0.7}
                          className="cursor-pointer"
                          onClick={() => toggleTraced(m.model_id)}
                        >
                          <title>{`${m.name}: ${m.axes[a.id].mean.toFixed(1)} (click to trace)`}</title>
                        </circle>
                      ))}
                      {pairDiff !== null && (
                        <g>
                          <text
                            x={R3_W - 4}
                            y={pairNoise ? y + 1 : y + 4.5}
                            textAnchor="end"
                            fontSize={13.5}
                            fontWeight={pairNoise ? 400 : 600}
                            fill={pairNoise ? DISPLAY.colors.ink3 : DISPLAY.colors.ink}
                            className="num"
                          >
                            {fmtSigned(pairDiff)}
                          </text>
                          {pairNoise && (
                            <text x={R3_W - 4} y={y + 17} textAnchor="end" fontSize={13.5} fill={DISPLAY.colors.ink3}>
                              within noise
                            </text>
                          )}
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Draw connected thread for EVERY active model */}
                {tracedIds.map((mid) => {
                  const m = models.find((x) => x.model_id === mid);
                  if (!m) return null;
                  const sr = seriesFor(mid);
                  const pts = orderedAxes
                    .map((a, i) => {
                      const g = m.axes[a.id];
                      if (!g) return null;
                      return { x: xScaleR3(Math.max(20, g.mean)), y: 42 + i * R3_ROW_H, v: g.mean, axis: a };
                    })
                    .filter((p): p is NonNullable<typeof p> => p !== null);
                  const dStr = lineGen(pts);
                  return (
                    <g key={mid}>
                      {dStr && <path d={dStr} fill="none" stroke={sr.color} strokeWidth={2} opacity={0.8} />}
                      {pts.map((pt) => (
                        <g key={`${mid}-${pt.axis.id}`} className="cursor-pointer" onClick={() => onSelectCell(m, pt.axis)}>
                          <title>{`${m.name} · ${pt.axis.name}: ${pt.v.toFixed(1)} (click for transcripts)`}</title>
                          <SeriesMark marker={sr.marker} color={sr.color} cx={pt.x} cy={pt.y} r={6.5} />
                        </g>
                      ))}
                    </g>
                  );
                })}
              </svg>
            </div>
            {tracedIds.length === 0 && (
              <p className="mt-2 text-[0.9375rem] text-ink-3">
                Pick models with the Models button above, or click any grey dot, to trace their fingerprints.
              </p>
            )}
          </div>
        </div>
      )}
      </div>
      {axisHover && (
        <FloatingTip rect={axisHover.rect} width={320}>
          <AxisTipBody axis={axisHover.axis} />
        </FloatingTip>
      )}
    </Panel>
  );
}
