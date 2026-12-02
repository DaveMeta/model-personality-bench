/**
 * Figure 3 · Rankings & behavioral fingerprints (D3-powered R1 Beeswarm, R2 Single-Column Lollipop,
 * and R3 Multi-Model Parallel 10-Axis Fingerprint Tracer). Zero snake-sorting.
 */
import { useMemo, useState } from 'react';
import * as d3 from 'd3';
import type { AxisConfig, ModelProfile } from '../types';
import { DISPLAY } from '../config';
import { fieldMedians, fmtSigned } from '../utils/analytics';
import { SCALE_EXPLAINERS, SCALE_ORDER } from '../utils/scales';
import { LabGlyph } from './LabMark';
import {
  Choice,
  DataTable,
  Panel,
  downloadText,
  toCsv,
  type PanelView,
  type TableColumn,
} from './ui';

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

  // R3 multi-model toggle state: default to 3 distinct frontier models so comparison is immediately vivid
  const defaultSelected = useMemo(() => {
    const preferred = [
      'openai/gpt-6.2-astra',
      'anthropic/claude-opus-5.5',
      'meta-llama/llama-4-scout',
    ].filter((id) => models.some((m) => m.model_id === id));
    return preferred.length > 0 ? preferred : models.slice(0, 2).map((m) => m.model_id);
  }, [models]);
  const [tracedIds, setTracedIds] = useState<string[]>(defaultSelected);

  const toggleTraced = (id: string) => {
    setTracedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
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
  const SWARM_W = 960;
  const SWARM_H = 260;
  const SWARM_PAD_L = 42;
  const SWARM_PAD_R = 42;
  const SWARM_BASE_Y = 142;
  const SWARM_R = 11.5;

  const xScaleSwarm = useMemo(
    () => d3.scaleLinear().domain([loBound, hiBound]).range([SWARM_PAD_L, SWARM_W - SWARM_PAD_R]),
    [loBound]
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
  }, [rankedDesc, xScaleSwarm]);

  const hoveredItem = hoverModelId
    ? rankedDesc.find((r) => r.model.model_id === hoverModelId) ?? null
    : null;

  const medVal = axis ? medians[axis.id] ?? 50 : 50;

  const headline = useMemo(() => {
    if (!axis || rankedDesc.length < 2) return 'Models ranked along each behavioral scale';
    const hi = rankedDesc[0];
    const lo = rankedDesc[rankedDesc.length - 1];
    return `${explainer?.chip ?? axis.name}: ${lo.model.name} (${lo.score.toFixed(0)}) to ${hi.model.name} (${hi.score.toFixed(0)})`;
  }, [axis, rankedDesc, explainer]);

  const tableColumns: TableColumn<(typeof rankedDesc)[number]>[] = [
    { key: 'rank', label: 'Rank', numeric: true, value: (r) => rankedDesc.indexOf(r) + 1 },
    { key: 'model', label: 'Model', value: (r) => r.model.name },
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
  const R2_W = 940;
  const R2_LEFT = 246;
  const R2_RIGHT = 72;
  const R2_ROW_H = 35;
  const xScaleR2 = useMemo(
    () => d3.scaleLinear().domain([loBound, hiBound]).range([R2_LEFT, R2_W - R2_RIGHT]),
    [loBound]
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
  const R3_W = 960;
  const R3_LEFT = 224;
  const R3_RIGHT = showPairDiff ? 116 : 58;
  const R3_ROW_H = 44;
  const R3_H = 34 + orderedAxes.length * R3_ROW_H + 26;
  const xScaleR3 = useMemo(() => d3.scaleLinear().domain([20, 100]).range([R3_LEFT, R3_W - R3_RIGHT]), [R3_RIGHT]);
  const lineGen = useMemo(
    () =>
      d3
        .line<{ x: number; y: number }>()
        .x((d) => d.x)
        .y((d) => d.y),
    []
  );

  const colorForTraced = (id: string) => {
    const idx = tracedIds.indexOf(id);
    return DISPLAY.threadPalette[(idx >= 0 ? idx : 0) % DISPLAY.threadPalette.length];
  };

  const controls = (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5 text-[0.9375rem]">
        <span className="mr-1 text-[0.875rem] text-ink-3">Scale:</span>
        {orderedAxes.map((a) => {
          const active = a.id === axis?.id;
          return (
            <button
              key={a.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setAxisId(a.id);
                setHoverModelId(null);
              }}
              className="pill"
            >
              {SCALE_EXPLAINERS[a.id]?.chip ?? a.short_name}
            </button>
          );
        })}
      </div>
      {view === 'chart' && (
        <div>
          <Choice
            label="Ranking chart"
            value={rankDisplay}
            options={[
              ['lollipop', 'ranked lollipop'],
              ['beeswarm', 'beeswarm distribution'],
            ]}
            onChange={setRankDisplay}
          />
        </div>
      )}
    </div>
  );

  return (
    <Panel
      id="rankings"
      figure="Figure 3 · Rankings & behavioral fingerprints"
      title={headline}
      headlineText={headline}
      share={{
        format: 'portrait',
        caption: axis ? `All ${rankedDesc.length} models ranked on ${axis.name} with 95% bootstrap intervals.` : undefined,
      }}
      definition="Inspect how every model distributes along a single behavioral scale, then compare multiple models side by side across all 10 scales."
      view={view}
      onView={setView}
      downloads={[{ label: 'CSV (this ranking)', run: csv }]}
      controls={controls}
    >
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
            <div className="grid gap-4 border border-rule bg-canvas px-4 py-3 text-[0.9375rem] md:grid-cols-2">
              <div>
                <div className="text-[0.8125rem] font-semibold uppercase tracking-[0.07em] text-you">
                  {explainer.lowTitle}
                </div>
                <p className="mt-0.5 text-ink-2">{explainer.lowDesc}</p>
              </div>
              <div>
                <div className="text-[0.8125rem] font-semibold uppercase tracking-[0.07em] text-accent">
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
              <h3 className="font-serif text-[1.25rem] text-ink">Distribution (beeswarm)</h3>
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
                viewBox={`0 0 ${SWARM_W} ${SWARM_H}`}
                className="block w-full min-w-[680px] max-w-[960px] overflow-visible select-none"
                role="img"
                aria-label={`Beeswarm distribution of ${rankedDesc.length} models on ${axis?.name ?? ''}`}
                onMouseLeave={() => setHoverModelId(null)}
              >
                <line x1={SWARM_PAD_L} x2={SWARM_W - SWARM_PAD_R} y1={SWARM_H - 36} y2={SWARM_H - 36} stroke={DISPLAY.colors.ink} strokeWidth={1} />
                {ticks.map((t) => (
                  <g key={t}>
                    <line x1={xScaleSwarm(t)} x2={xScaleSwarm(t)} y1={32} y2={SWARM_H - 36} stroke={DISPLAY.colors.grid} />
                    <text x={xScaleSwarm(t)} y={SWARM_H - 18} textAnchor="middle" fontSize={13} fill={DISPLAY.colors.ink3} className="num">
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
                <text x={xScaleSwarm(medVal)} y={16} textAnchor="middle" fontSize={12.5} fill={DISPLAY.colors.ink3}>
                  Median {medVal.toFixed(1)}
                </text>

                <text x={SWARM_PAD_L} y={SWARM_H - 1} fontSize={13} fontWeight={600} fill={DISPLAY.colors.you}>
                  ← {explainer?.lowTitle.replace(/^0 · /, '') ?? axis?.low_pole}
                </text>
                <text x={SWARM_W - SWARM_PAD_R} y={SWARM_H - 1} textAnchor="end" fontSize={13} fontWeight={600} fill={DISPLAY.colors.accent}>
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
              <h3 className="font-serif text-[1.25rem] text-ink">
                Ranked order (highest to lowest)
              </h3>
              <span className="text-[0.875rem] text-ink-3">
                Shaded band behind each dot = 95% bootstrap interval. Click any row for transcripts.
              </span>
            </div>
            <div className="hscroll">
              <svg
                viewBox={`0 0 ${R2_W} ${38 + rankedDesc.length * R2_ROW_H + 22}`}
                className="block w-full min-w-[680px] max-w-[940px] select-none"
                role="list"
                aria-label={`${axis?.name ?? ''} ranked 1 to ${rankedDesc.length}`}
              >
                <text x={R2_LEFT} y={16} fontSize={12.5} fontWeight={600} fill={DISPLAY.colors.you}>
                  ← {explainer?.lowTitle.replace(/^0 · /, '') ?? axis?.low_pole}
                </text>
                <text x={R2_W - R2_RIGHT} y={16} textAnchor="end" fontSize={12.5} fontWeight={600} fill={DISPLAY.colors.accent}>
                  {explainer?.highTitle.replace(/^100 · /, '') ?? axis?.high_pole} →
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
                      fontSize={12.5}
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
                      <text x={20} y={y + 4.5} textAnchor="end" fontSize={13} fill={DISPLAY.colors.ink3} className="num">
                        {idx + 1}
                      </text>
                      <text x={32} y={y + 4.5} fontSize={14.5} fontWeight={600} fill={DISPLAY.colors.ink}>
                        {r.model.name}
                      </text>
                      <text x={R2_LEFT - 14} y={y + 4.5} textAnchor="end" fontSize={12.5} fill={DISPLAY.colors.ink3}>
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
                      <text x={R2_W - 6} y={y + 4.5} textAnchor="end" fontSize={14.5} fontWeight={600} fill={DISPLAY.colors.ink} className="num">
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
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="font-serif text-[1.375rem] leading-snug text-ink">
                  10-axis fingerprint &amp; head-to-head comparison
                </h3>
                <p className="mt-0.5 text-[0.9375rem] text-ink-2">
                  Toggle any combination of models on or off to compare them across all 10 scales. Selecting exactly two
                  models shows their exact A − B gap (and flags differences within the 95% noise interval).
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-[0.875rem]">
                <button
                  type="button"
                  onClick={() =>
                    setTracedIds(
                      ['openai/gpt-6.2-astra', 'anthropic/claude-opus-5.5', 'google/gemini-4-neon'].filter((id) =>
                        models.some((m) => m.model_id === id)
                      )
                    )
                  }
                  className="text-accent underline underline-offset-2 hover:text-ink"
                >
                  Frontier 3
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTracedIds(
                      ['qwen/qwen4-max', 'deepseek/deepseek-v4-pro-0813', 'meta-llama/llama-4-scout'].filter((id) =>
                        models.some((m) => m.model_id === id)
                      )
                    )
                  }
                  className="text-accent underline underline-offset-2 hover:text-ink"
                >
                  Open-weight 3
                </button>
                <button
                  type="button"
                  onClick={() => setTracedIds([])}
                  className="text-ink-3 underline underline-offset-2 hover:text-ink"
                >
                  Clear all
                </button>
              </div>
            </div>

            {/* Multi-select model toggle pills (same unified pill convention; small swatch keys each thread color) */}
            <div className="mb-4 flex flex-wrap gap-1.5">
              {models.map((m) => {
                const active = tracedIds.includes(m.model_id);
                const col = active ? colorForTraced(m.model_id) : undefined;
                return (
                  <button
                    key={m.model_id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTraced(m.model_id)}
                    className="pill"
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: active ? col : 'transparent',
                        border: active ? `1.5px solid ${col}` : '1.5px solid #b5b0a5',
                      }}
                    />
                    {m.name}
                  </button>
                );
              })}
            </div>

            <div className="hscroll">
              <svg
                viewBox={`0 0 ${R3_W} ${R3_H}`}
                className="block w-full min-w-[700px] max-w-[960px] select-none"
                role="img"
                aria-label="Parallel 10-axis behavioral fingerprint across selected models"
              >
                {[20, 40, 60, 80, 100].map((t) => (
                  <g key={t}>
                    <line x1={xScaleR3(t)} x2={xScaleR3(t)} y1={22} y2={R3_H - 22} stroke={DISPLAY.colors.grid} />
                    <text x={xScaleR3(t)} y={R3_H - 6} textAnchor="middle" fontSize={12.5} fill={DISPLAY.colors.ink3} className="num">
                      {t}
                    </text>
                  </g>
                ))}
                {showPairDiff && twoModels?.a && twoModels?.b && (
                  <text x={R3_W - 4} y={16} textAnchor="end" fontSize={12} fontWeight={600} fill={DISPLAY.colors.ink3}>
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
                      <text x={0} y={y + 3} fontSize={14} fontWeight={600} fill={DISPLAY.colors.ink}>
                        {a.name}
                      </text>
                      <text x={0} y={y + 18} fontSize={12} fill={DISPLAY.colors.ink3}>
                        {ex?.chip ?? a.short_name}
                      </text>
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
                            <text x={R3_W - 4} y={y + 15} textAnchor="end" fontSize={11} fill={DISPLAY.colors.ink3}>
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
                  const col = colorForTraced(mid);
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
                      {dStr && <path d={dStr} fill="none" stroke={col} strokeWidth={2.5} opacity={0.86} />}
                      {pts.map((pt) => (
                        <circle
                          key={`${mid}-${pt.axis.id}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={6.5}
                          fill={m.open_weights ? '#ffffff' : col}
                          stroke={col}
                          strokeWidth={2}
                          className="cursor-pointer"
                          onClick={() => onSelectCell(m, pt.axis)}
                        >
                          <title>{`${m.name} · ${pt.axis.name}: ${pt.v.toFixed(1)} (click for transcripts)`}</title>
                        </circle>
                      ))}
                    </g>
                  );
                })}
              </svg>
            </div>
            {tracedIds.length === 0 && (
              <p className="mt-2 text-[0.9375rem] text-ink-3">
                Select one or more models above (or click any grey dot on the chart) to trace their signatures.
              </p>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
