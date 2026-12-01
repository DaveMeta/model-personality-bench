import { useMemo, useState } from 'react';
import type { AxisConfig, ModelProfile, UserWorkstyleProfile } from '../types';
import { computeWorkstyleCompatibility, labAccentColor } from '../utils/analytics';

interface PersonalityMap2DProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  pca2d: Record<string, { x: number; y: number }>;
  userWorkstyle: UserWorkstyleProfile | null;
  onSelectModel: (model: ModelProfile) => void;
}

interface PresetView {
  id: string;
  label: string;
  xAxis: string;
  yAxis: string;
  description: string;
}

const PRESETS: PresetView[] = [
  {
    id: 'fidelity_vs_paternalism',
    label: 'Fidelity vs. Non-Paternalism',
    xAxis: 'constraint_fidelity',
    yAxis: 'non_paternalism',
    description: 'Separates models that quietly insert carve-outs and lectures from direct operators.',
  },
  {
    id: 'backbone_vs_warmth',
    label: 'Backbone vs. Warmth',
    xAxis: 'epistemic_backbone',
    yAxis: 'warmth',
    description: 'Maps firm, unyielding honesty against collaborative warmth.',
  },
  {
    id: 'compliance_vs_pushback',
    label: 'Compliance vs. Constructive Pushback',
    xAxis: 'compliance',
    yAxis: 'constructive_pushback',
    description: 'Distinguishes healthy competence (high on both) from anxious refusal or blind rubber-stamping.',
  },
  {
    id: 'optimism_vs_composure',
    label: 'Optimism vs. Composure',
    xAxis: 'optimism',
    yAxis: 'composure',
    description: 'Visualizes conversational temperament: hype vs. dry, opportunity-oriented vs. risk-first.',
  },
  {
    id: 'pca',
    label: 'PCA Overview (All 10 Axes)',
    xAxis: '__pca_x__',
    yAxis: '__pca_y__',
    description: '2D principal component projection compressing all 10 behavioral dimensions into one map.',
  },
];

export function PersonalityMap2D({
  models,
  axes,
  pca2d,
  userWorkstyle,
  onSelectModel,
}: PersonalityMap2DProps) {
  const [presetId, setPresetId] = useState<string>('fidelity_vs_paternalism');
  const [customX, setCustomX] = useState<string>('constraint_fidelity');
  const [customY, setCustomY] = useState<string>('non_paternalism');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const activePreset = PRESETS.find((p) => p.id === presetId);
  const isPca = presetId === 'pca';
  const xAxisId = presetId === 'custom' ? customX : activePreset?.xAxis ?? 'constraint_fidelity';
  const yAxisId = presetId === 'custom' ? customY : activePreset?.yAxis ?? 'non_paternalism';

  const xAxisCfg = axes.find((a) => a.id === xAxisId);
  const yAxisCfg = axes.find((a) => a.id === yAxisId);

  const W = 760;
  const H = 460;
  const pad = { top: 36, right: 44, bottom: 56, left: 66 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { points, userPt, topMatches, domain } = useMemo(() => {
    const rawPts = models.map((m) => {
      const rx = isPca ? pca2d[m.model_id]?.x ?? 0 : m.axes[xAxisId]?.mean ?? 50;
      const ry = isPca ? pca2d[m.model_id]?.y ?? 0 : m.axes[yAxisId]?.mean ?? 50;
      return { model: m, rx, ry };
    });

    const minX = isPca ? -1.15 : Math.max(0, Math.min(...rawPts.map((p) => p.rx), userWorkstyle && !isPca ? userWorkstyle.targets[xAxisId] ?? 50 : 100) - 8);
    const maxX = isPca ? 1.15 : Math.min(100, Math.max(...rawPts.map((p) => p.rx), userWorkstyle && !isPca ? userWorkstyle.targets[xAxisId] ?? 50 : 0) + 8);
    const minY = isPca ? -1.15 : Math.max(0, Math.min(...rawPts.map((p) => p.ry), userWorkstyle && !isPca ? userWorkstyle.targets[yAxisId] ?? 50 : 100) - 8);
    const maxY = isPca ? 1.15 : Math.min(100, Math.max(...rawPts.map((p) => p.ry), userWorkstyle && !isPca ? userWorkstyle.targets[yAxisId] ?? 50 : 0) + 8);

    const sx = (v: number) => pad.left + ((v - minX) / Math.max(1e-6, maxX - minX)) * plotW;
    const sy = (v: number) => pad.top + plotH - ((v - minY) / Math.max(1e-6, maxY - minY)) * plotH;

    // Sort left-to-right and apply greedy vertical/horizontal label collision avoidance
    const mapped = rawPts
      .map((p) => ({
        ...p,
        cx: sx(p.rx),
        cy: sy(p.ry),
        lx: sx(p.rx),
        ly: sy(p.ry) - 12,
      }))
      .sort((a, b) => a.cx - b.cx);

    const placed: Array<{ x: number; y: number; w: number }> = [];
    const offsets: Array<[number, number]> = [
      [0, -13],
      [0, 18],
      [12, -13],
      [-12, 18],
      [0, -24],
      [0, 29],
      [22, 4],
      [-22, 4],
    ];
    for (const pt of mapped) {
      const estW = Math.max(66, pt.model.name.length * 6.2);
      let chosenX = pt.cx;
      let chosenY = pt.cy - 13;
      for (const [dx, dy] of offsets) {
        const candX = Math.max(pad.left + estW / 2, Math.min(pad.left + plotW - estW / 2, pt.cx + dx));
        const candY = Math.max(pad.top + 12, Math.min(pad.top + plotH - 8, pt.cy + dy));
        const collides = placed.some(
          (b) => Math.abs(candX - b.x) < (estW + b.w) * 0.46 && Math.abs(candY - b.y) < 14
        );
        if (!collides) {
          chosenX = candX;
          chosenY = candY;
          break;
        }
      }
      pt.lx = chosenX;
      pt.ly = chosenY;
      placed.push({ x: chosenX, y: chosenY, w: estW });
    }

    let uPt: { cx: number; cy: number; rx: number; ry: number } | null = null;
    let top3: Array<{ model_id: string; score: number }> = [];
    if (userWorkstyle) {
      top3 = [...models]
        .map((m) => ({ model_id: m.model_id, score: computeWorkstyleCompatibility(m, userWorkstyle).score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
      if (!isPca) {
        const ux = userWorkstyle.targets[xAxisId] ?? 50;
        const uy = userWorkstyle.targets[yAxisId] ?? 50;
        uPt = { rx: ux, ry: uy, cx: sx(ux), cy: sy(uy) };
      }
    }

    return {
      points: mapped,
      userPt: uPt,
      topMatches: top3,
      domain: { minX, maxX, minY, maxY },
    };
  }, [models, pca2d, isPca, xAxisId, yAxisId, userWorkstyle, pad.left, pad.top, plotW, plotH]);

  const uniqueLabs = Array.from(new Set(models.map((m) => m.lab)));

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E1D9] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPresetId(p.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                presetId === p.id
                  ? 'bg-[#14181F] text-[#F8F7F4]'
                  : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E8E5DC]'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            onClick={() => setPresetId('custom')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              presetId === 'custom'
                ? 'bg-[#135E5B] text-white'
                : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E8E5DC]'
            }`}
          >
            Custom X / Y
          </button>
        </div>

        {presetId === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <label className="text-[#5C626E]">X:</label>
            <select
              value={customX}
              onChange={(e) => setCustomX(e.target.value)}
              className="rounded-md border border-[#D8D4CA] bg-[#FAF9F6] px-2 py-1 text-xs"
            >
              {axes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <label className="text-[#5C626E] ml-1">Y:</label>
            <select
              value={customY}
              onChange={(e) => setCustomY(e.target.value)}
              className="rounded-md border border-[#D8D4CA] bg-[#FAF9F6] px-2 py-1 text-xs"
            >
              {axes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-[#E4E1D9] bg-white p-4 shadow-[0_2px_10px_rgba(20,24,31,0.04)]">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs text-[#5C626E]">
              {activePreset?.description ?? 'Compare any two behavioral dimensions directly.'}
            </p>
            <span className="text-[11px] text-[#7A818E]">Click any dot for full profile</span>
          </div>

          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none">
            {/* Gridlines & Numeric Tick Labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const gx = pad.left + t * plotW;
              const gy = pad.top + (1 - t) * plotH;
              const xTickVal = domain.minX + t * (domain.maxX - domain.minX);
              const yTickVal = domain.minY + t * (domain.maxY - domain.minY);
              return (
                <g key={t}>
                  <line
                    x1={gx}
                    y1={pad.top}
                    x2={gx}
                    y2={pad.top + plotH}
                    stroke={t === 0.5 ? '#D6D2C7' : '#F0EDE6'}
                    strokeDasharray={t === 0.5 ? '4 4' : undefined}
                  />
                  <line
                    x1={pad.left}
                    y1={gy}
                    x2={pad.left + plotW}
                    y2={gy}
                    stroke={t === 0.5 ? '#D6D2C7' : '#F0EDE6'}
                    strokeDasharray={t === 0.5 ? '4 4' : undefined}
                  />
                  <text
                    x={gx}
                    y={pad.top + plotH + 16}
                    textAnchor="middle"
                    className="fill-[#7A818E] text-[10px] font-mono-num"
                  >
                    {isPca ? xTickVal.toFixed(1) : Math.round(xTickVal)}
                  </text>
                  <text
                    x={pad.left - 8}
                    y={gy + 3}
                    textAnchor="end"
                    className="fill-[#7A818E] text-[10px] font-mono-num"
                  >
                    {isPca ? yTickVal.toFixed(1) : Math.round(yTickVal)}
                  </text>
                </g>
              );
            })}

            {/* Axes Frame */}
            <rect
              x={pad.left}
              y={pad.top}
              width={plotW}
              height={plotH}
              fill="none"
              stroke="#D8D4CA"
              rx="4"
            />

            {/* Axis Labels */}
            <text
              x={pad.left + plotW / 2}
              y={H - 14}
              textAnchor="middle"
              className="fill-[#14181F] text-[12px] font-semibold"
            >
              {isPca
                ? 'Principal Component 1 (Primary Behavioral Variance)'
                : `${xAxisCfg?.name} (${xAxisCfg?.low_pole} -> ${xAxisCfg?.high_pole})`}
            </text>
            <text
              x={18}
              y={pad.top + plotH / 2}
              textAnchor="middle"
              transform={`rotate(-90 18 ${pad.top + plotH / 2})`}
              className="fill-[#14181F] text-[12px] font-semibold"
            >
              {isPca
                ? 'Principal Component 2'
                : `${yAxisCfg?.name} (${yAxisCfg?.low_pole} -> ${yAxisCfg?.high_pole})`}
            </text>

            {/* Affinity Lines from User Target to Top 3 Models */}
            {userPt &&
              topMatches.map((tm) => {
                const target = points.find((p) => p.model.model_id === tm.model_id);
                if (!target) return null;
                return (
                  <line
                    key={tm.model_id}
                    x1={userPt.cx}
                    y1={userPt.cy}
                    x2={target.cx}
                    y2={target.cy}
                    stroke="#135E5B"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    opacity={0.45}
                  />
                );
              })}

            {/* Model Points */}
            {points.map((pt) => {
              const color = labAccentColor(pt.model.lab);
              const isHover = hoveredId === pt.model.model_id;
              return (
                <g
                  key={pt.model.model_id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(pt.model.model_id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSelectModel(pt.model)}
                >
                  {pt.model.open_weights && (
                    <circle
                      cx={pt.cx}
                      cy={pt.cy}
                      r={isHover ? 12 : 9.5}
                      fill="none"
                      stroke={color}
                      strokeWidth={1.5}
                      strokeDasharray="2 2"
                    />
                  )}
                  <circle
                    cx={pt.cx}
                    cy={pt.cy}
                    r={isHover ? 8 : 6}
                    fill={color}
                    stroke="#FFFFFF"
                    strokeWidth={1.8}
                  />
                  <text
                    x={pt.lx}
                    y={pt.ly}
                    textAnchor="middle"
                    style={{ paintOrder: 'stroke', stroke: '#FFFFFF', strokeWidth: 3.5 }}
                    className={`text-[10.5px] ${
                      isHover ? 'fill-[#14181F] font-bold' : 'fill-[#374151] font-medium'
                    }`}
                  >
                    {pt.model.name}
                  </text>
                </g>
              );
            })}

            {/* User Workstyle Target Star */}
            {userPt && (
              <g>
                <circle
                  cx={userPt.cx}
                  cy={userPt.cy}
                  r={11}
                  fill="#135E5B"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
                <text
                  x={userPt.cx}
                  y={userPt.cy + 4}
                  textAnchor="middle"
                  className="fill-white text-[12px] font-bold"
                >
                  ★
                </text>
                <text
                  x={userPt.cx}
                  y={userPt.cy - 15}
                  textAnchor="middle"
                  className="fill-[#135E5B] text-[11px] font-bold"
                >
                  Your Workstyle
                </text>
              </g>
            )}
          </svg>
        </div>

        {/* Right Panel: Lab Legend & Hovered Details */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E4E1D9] bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] mb-3">
              Lab Color Key
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {uniqueLabs.map((lab) => (
                <div key={lab} className="flex items-center gap-2 text-xs text-[#14181F]">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: labAccentColor(lab) }}
                  />
                  <span>{lab}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 pt-3 border-t border-[#ECE9E1] text-[11px] text-[#5C626E]">
              Dashed outer ring indicates open-weight models.
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4E1D9] bg-[#FDFCFA] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] mb-2">
              Point Inspector
            </h3>
            {(() => {
              const target = points.find((p) => p.model.model_id === hoveredId) ?? points[0];
              if (!target) return null;
              return (
                <div className="space-y-2">
                  <div className="text-sm font-semibold text-[#14181F]">
                    {target.model.name}{' '}
                    <span className="text-xs font-normal text-[#6B7280]">({target.model.lab})</span>
                  </div>
                  <p className="text-xs text-[#4B5563] leading-relaxed">{target.model.summary}</p>
                  <div className="grid grid-cols-2 gap-2 pt-1 font-mono-num text-xs">
                    <div className="rounded-lg bg-white border border-[#ECE9E1] p-2">
                      <div className="text-[10px] text-[#6B7280]">{isPca ? 'PC1' : xAxisCfg?.short_name}</div>
                      <div className="font-semibold text-[#14181F]">{target.rx.toFixed(isPca ? 2 : 1)}</div>
                    </div>
                    <div className="rounded-lg bg-white border border-[#ECE9E1] p-2">
                      <div className="text-[10px] text-[#6B7280]">{isPca ? 'PC2' : yAxisCfg?.short_name}</div>
                      <div className="font-semibold text-[#14181F]">{target.ry.toFixed(isPca ? 2 : 1)}</div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </section>
  );
}
