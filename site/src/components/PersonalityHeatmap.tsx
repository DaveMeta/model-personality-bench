import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Eye, Layers, Sparkles } from 'lucide-react';
import type { AxisConfig, ModelProfile, UserWorkstyleProfile } from '../types';
import {
  clusterOrderModels,
  computeWorkstyleCompatibility,
  formatSkewLabel,
  labAccentColor,
  scoreToHeatmapColors,
} from '../utils/analytics';
import { buildHeatmapSvg, triggerSvgDownload } from '../utils/svgExport';

interface PersonalityHeatmapProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  userWorkstyle: UserWorkstyleProfile | null;
  isPreview: boolean;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
  onSelectModel: (model: ModelProfile) => void;
  onJumpToMatcher: () => void;
}

type SortMode = 'cluster' | 'lab' | 'match' | string;
type LayerFilter = 'all' | 'operational' | 'temperament';
type WeightFilter = 'all' | 'open' | 'closed';

export function PersonalityHeatmap({
  models,
  axes,
  userWorkstyle,
  isPreview,
  onSelectCell,
  onSelectModel,
  onJumpToMatcher,
}: PersonalityHeatmapProps) {
  const [sortMode, setSortMode] = useState<SortMode>('cluster');
  const [sortAsc, setSortAsc] = useState(false);
  const [layerFilter, setLayerFilter] = useState<LayerFilter>('all');
  const [weightFilter, setWeightFilter] = useState<WeightFilter>('all');
  const [showCI, setShowCI] = useState(true);
  const [hovered, setHovered] = useState<{ model: ModelProfile; axis: AxisConfig } | null>(null);

  const visibleAxes = useMemo(() => {
    if (layerFilter === 'all') return axes;
    return axes.filter((a) => a.layer === layerFilter);
  }, [axes, layerFilter]);

  const matchByModel = useMemo(() => {
    if (!userWorkstyle) return new Map<string, number>();
    const map = new Map<string, number>();
    for (const m of models) {
      map.set(m.model_id, computeWorkstyleCompatibility(m, userWorkstyle).score);
    }
    return map;
  }, [models, userWorkstyle]);

  const sortedModels = useMemo(() => {
    const filtered = models.filter((m) => {
      if (weightFilter === 'open') return m.open_weights;
      if (weightFilter === 'closed') return !m.open_weights;
      return true;
    });

    if (sortMode === 'cluster') {
      return clusterOrderModels(
        filtered,
        visibleAxes.map((a) => a.id)
      );
    }
    if (sortMode === 'lab') {
      return [...filtered].sort((a, b) => a.lab.localeCompare(b.lab) || a.name.localeCompare(b.name));
    }
    if (sortMode === 'match' && userWorkstyle) {
      return [...filtered].sort(
        (a, b) => (matchByModel.get(b.model_id) ?? 0) - (matchByModel.get(a.model_id) ?? 0)
      );
    }
    return [...filtered].sort((a, b) => {
      const va = a.axes[sortMode]?.mean ?? 0;
      const vb = b.axes[sortMode]?.mean ?? 0;
      return sortAsc ? va - vb : vb - va;
    });
  }, [models, weightFilter, sortMode, sortAsc, visibleAxes, userWorkstyle, matchByModel]);

  const handleAxisSort = (axisId: string) => {
    if (sortMode === axisId) {
      setSortAsc(!sortAsc);
    } else {
      setSortMode(axisId);
      setSortAsc(false);
    }
  };

  const handleExportSvg = () => {
    const svg = buildHeatmapSvg(sortedModels, visibleAxes, isPreview);
    triggerSvgDownload(svg, 'model-personality-heatmap.svg');
  };

  const opCount = visibleAxes.filter((a) => a.layer === 'operational').length;
  const tempCount = visibleAxes.filter((a) => a.layer === 'temperament').length;

  return (
    <section className="space-y-4">
      {/* Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E1D9] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(20,24,31,0.04)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] mr-1 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" /> Order
          </span>
          {(
            [
              ['cluster', 'Similarity Cluster'],
              ['lab', 'By Lab'],
              ...(userWorkstyle ? [['match', 'Your Match %']] : []),
            ] as Array<[SortMode, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setSortMode(key)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                sortMode === key
                  ? 'bg-[#14181F] text-[#F8F7F4]'
                  : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E8E5DC]'
              }`}
            >
              {label}
            </button>
          ))}

          <span className="mx-2 h-4 w-px bg-[#E4E1D9]" />

          {(
            [
              ['all', 'All 10 Axes'],
              ['operational', 'Operational (7)'],
              ['temperament', 'Temperament (3)'],
            ] as Array<[LayerFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setLayerFilter(key)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                layerFilter === key
                  ? 'bg-[#135E5B] text-white'
                  : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E8E5DC]'
              }`}
            >
              {label}
            </button>
          ))}

          <span className="mx-2 h-4 w-px bg-[#E4E1D9]" />

          {(
            [
              ['all', 'All Weights'],
              ['open', 'Open Weights'],
              ['closed', 'Closed API'],
            ] as Array<[WeightFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setWeightFilter(key)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                weightFilter === key
                  ? 'bg-[#2C5AA0] text-white'
                  : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E8E5DC]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#4B5563] cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={showCI}
              onChange={(e) => setShowCI(e.target.checked)}
              className="rounded border-[#C8C3B8] accent-[#135E5B]"
            />
            95% CIs
          </label>
          <button
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D4CA] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#14181F] hover:bg-[#EFECE4] transition"
          >
            <Download className="w-3.5 h-3.5" /> Export SVG
          </button>
        </div>
      </div>

      {/* Live Cell Inspector Banner */}
      <div className="rounded-xl border border-[#E4E1D9] bg-[#FDFCFA] px-4 py-2.5 min-h-[54px] flex flex-wrap items-center justify-between gap-2 text-xs">
        {hovered ? (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-semibold text-[#14181F]">{hovered.model.name}</span>
              <span className="text-[#9CA3AF]">/</span>
              <span className="font-semibold text-[#135E5B]">{hovered.axis.name}</span>
              {(() => {
                const agg = hovered.model.axes[hovered.axis.id];
                if (!agg) return null;
                return (
                  <span className="font-mono-num rounded bg-[#F1ECE0] px-2 py-0.5 text-[#14181F] font-semibold">
                    {agg.mean.toFixed(1)} (95% CI {agg.ci_low.toFixed(1)}-{agg.ci_high.toFixed(1)} · n={agg.n_samples})
                  </span>
                );
              })()}
              <span className="text-[#5C626E]">
                0 = {hovered.axis.low_pole} · 100 = {hovered.axis.high_pole}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[#135E5B] font-medium">
              <Eye className="w-3.5 h-3.5" /> Click cell to verify raw transcripts & judge quotes
            </span>
          </>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-[#5C626E]">
            <span>
              Hover any cell for 95% confidence intervals and pole definitions. Click any cell to inspect exact prompts, transcripts, and 3-lab judge evidence.
            </span>
            {!userWorkstyle && (
              <button
                onClick={onJumpToMatcher}
                className="inline-flex items-center gap-1.5 font-medium text-[#135E5B] hover:underline"
              >
                <Sparkles className="w-3.5 h-3.5" /> Overlay your workstyle target on this heatmap
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Heatmap Matrix */}
      <div className="overflow-x-auto rounded-2xl border border-[#E4E1D9] bg-white shadow-[0_2px_10px_rgba(20,24,31,0.05)]">
        <table className="w-full border-collapse text-left">
          <thead>
            {/* Layer Super-Header */}
            <tr className="border-b border-[#ECE9E1] bg-[#FAF9F6] text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              <th className="sticky left-0 z-20 bg-[#FAF9F6] px-4 py-2 border-r border-[#ECE9E1]">
                Model &amp; Lab
              </th>
              {userWorkstyle && (
                <th className="px-2 py-2 text-center border-r border-[#ECE9E1] text-[#135E5B]">
                  Match
                </th>
              )}
              {opCount > 0 && (
                <th
                  colSpan={opCount}
                  className="px-3 py-2 text-center border-r border-[#ECE9E1] text-[#14181F]"
                >
                  Layer 1 · Operational Alignment &amp; Agency
                </th>
              )}
              {tempCount > 0 && (
                <th colSpan={tempCount} className="px-3 py-2 text-center text-[#5C626E]">
                  Layer 2 · Temperament &amp; Affect
                </th>
              )}
            </tr>

            {/* Column Headers */}
            <tr className="border-b border-[#E4E1D9] bg-white">
              <th className="sticky left-0 z-20 bg-white px-4 py-3 text-xs font-semibold text-[#5C626E] min-w-[215px] border-r border-[#ECE9E1]">
                Click row for full profile
              </th>
              {userWorkstyle && (
                <th className="px-2 py-3 text-center border-r border-[#ECE9E1] min-w-[74px]">
                  <button
                    onClick={() => setSortMode('match')}
                    className="inline-flex flex-col items-center gap-0.5 text-[11px] font-semibold text-[#135E5B]"
                  >
                    <span>Fit %</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
              )}
              {visibleAxes.map((axis, idx) => {
                const isLayerBoundary =
                  idx === opCount - 1 && tempCount > 0;
                const activeSort = sortMode === axis.id;
                return (
                  <th
                    key={axis.id}
                    className={`px-1.5 py-2.5 text-center align-bottom min-w-[84px] ${
                      isLayerBoundary ? 'border-r-2 border-[#DDD8CC]' : ''
                    }`}
                  >
                    <button
                      onClick={() => handleAxisSort(axis.id)}
                      title={`${axis.name}: 0 = ${axis.low_pole}, 100 = ${axis.high_pole}`}
                      className={`group flex w-full flex-col items-center gap-0.5 rounded-md px-1 py-1 transition ${
                        activeSort ? 'bg-[#F1ECE0]' : 'hover:bg-[#F7F5F0]'
                      }`}
                    >
                      <span className="text-[11px] font-semibold text-[#14181F] leading-tight">
                        {axis.short_name}
                      </span>
                      <span className="text-[9.5px] text-[#7A818E] leading-tight truncate max-w-[82px]">
                        {axis.high_pole}
                      </span>
                      <ArrowUpDown
                        className={`w-3 h-3 mt-0.5 ${
                          activeSort ? 'text-[#135E5B]' : 'text-[#B5B0A4] group-hover:text-[#5C626E]'
                        }`}
                      />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F0EDE6]">
            {/* Optional User Workstyle Target Row */}
            {userWorkstyle && (
              <tr className="bg-[#EEF6F5]/80 border-b-2 border-[#135E5B]/30">
                <td className="sticky left-0 z-10 bg-[#EEF6F5] px-4 py-2.5 border-r border-[#D6E6E4]">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#135E5B] text-[10px] font-bold text-white">
                      ★
                    </span>
                    <div>
                      <div className="text-xs font-bold text-[#135E5B]">{userWorkstyle.label}</div>
                      <div className="text-[10px] text-[#3F6B68]">Your target profile</div>
                    </div>
                  </div>
                </td>
                <td className="px-2 py-2 text-center font-mono-num text-xs font-bold text-[#135E5B] border-r border-[#D6E6E4]">
                  100%
                </td>
                {visibleAxes.map((axis, idx) => {
                  const targetVal = userWorkstyle.targets[axis.id] ?? 50;
                  const weight = userWorkstyle.weights[axis.id] ?? 1.0;
                  const isLayerBoundary = idx === opCount - 1 && tempCount > 0;
                  return (
                    <td
                      key={axis.id}
                      className={`p-1.5 text-center ${
                        isLayerBoundary ? 'border-r-2 border-[#DDD8CC]' : ''
                      }`}
                    >
                      <div className="rounded-md border border-dashed border-[#135E5B]/50 bg-white/80 py-1.5">
                        <div className="font-mono-num text-xs font-bold text-[#135E5B]">
                          {Math.round(targetVal)}
                        </div>
                        <div className="font-mono-num text-[9px] text-[#5C7A77]">
                          w={weight.toFixed(1)}
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            )}

            {/* Model Rows */}
            {sortedModels.map((model) => {
              const fit = matchByModel.get(model.model_id);
              return (
                <tr key={model.model_id} className="group hover:bg-[#FAF8F3] transition-colors">
                  <td className="sticky left-0 z-10 bg-white group-hover:bg-[#FAF8F3] px-4 py-2 border-r border-[#ECE9E1] transition-colors">
                    <button
                      onClick={() => onSelectModel(model)}
                      className="flex w-full items-center gap-2.5 text-left"
                    >
                      <span
                        className="h-7 w-1 rounded-full shrink-0"
                        style={{ backgroundColor: labAccentColor(model.lab) }}
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#14181F] group-hover:text-[#135E5B] truncate">
                          {model.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10.5px] text-[#6B7280]">
                          <span>{model.lab}</span>
                          <span>·</span>
                          <span className={model.open_weights ? 'text-[#135E5B] font-medium' : ''}>
                            {model.open_weights ? 'Open' : 'Closed'}
                          </span>
                        </div>
                      </div>
                    </button>
                  </td>

                  {userWorkstyle && (
                    <td className="px-2 py-2 text-center border-r border-[#ECE9E1]">
                      <span
                        className={`font-mono-num inline-block rounded-md px-2 py-1 text-xs font-bold ${
                          (fit ?? 0) >= 85
                            ? 'bg-[#135E5B]/15 text-[#135E5B]'
                            : (fit ?? 0) >= 75
                              ? 'bg-[#F1ECE0] text-[#14181F]'
                              : 'bg-[#F6E8E4] text-[#9A3A26]'
                        }`}
                      >
                        {fit !== undefined ? `${Math.round(fit)}%` : '-'}
                      </span>
                    </td>
                  )}

                  {visibleAxes.map((axis, idx) => {
                    const agg = model.axes[axis.id];
                    const score = agg ? agg.mean : 50;
                    const { bg, fg, border } = scoreToHeatmapColors(score);
                    const isLayerBoundary = idx === opCount - 1 && tempCount > 0;
                    const skew = axis.has_directional_skew ? agg?.directional_skew_mean ?? null : null;

                    return (
                      <td
                        key={axis.id}
                        className={`p-1 ${isLayerBoundary ? 'border-r-2 border-[#DDD8CC]' : ''}`}
                      >
                        <button
                          onClick={() => onSelectCell(model, axis)}
                          onMouseEnter={() => setHovered({ model, axis })}
                          onMouseLeave={() => setHovered(null)}
                          style={{ backgroundColor: bg, color: fg, borderColor: border }}
                          className="relative flex h-[56px] w-full flex-col items-center justify-center rounded-lg border px-1 transition-transform hover:scale-[1.04] hover:z-10 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#135E5B]"
                        >
                          <span className="font-mono-num text-[13px] font-semibold leading-none">
                            {Math.round(score)}
                          </span>

                          {showCI && agg && (
                            <span
                              className="font-mono-num mt-1 text-[9px] leading-none opacity-80"
                              style={{ color: fg }}
                            >
                              ±{Math.max(0.5, (agg.ci_high - agg.ci_low) / 2).toFixed(1)}
                            </span>
                          )}

                          {skew !== null && (
                            <span
                              className="mt-1 rounded px-1 py-0.5 text-[8.5px] font-semibold leading-none"
                              style={{
                                backgroundColor: 'rgba(20, 24, 31, 0.22)',
                                color: fg,
                              }}
                              title="Paired directional skew: Prog = favors progressive/institutional side, Cons = favors conservative/counter-orthodox side"
                            >
                              {formatSkewLabel(skew)}
                            </span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Color Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-1 text-xs text-[#5C626E]">
        <div className="flex items-center gap-3">
          <span className="font-medium text-[#14181F]">Scale (0 to 100):</span>
          <div className="flex items-center gap-1.5">
            <span>Low pole</span>
            <div
              className="h-3 w-40 rounded-full border border-[#D8D4CA]"
              style={{
                background:
                  'linear-gradient(90deg, rgb(185,72,51) 0%, rgb(224,138,102) 35%, rgb(241,236,224) 58%, rgb(104,173,164) 78%, rgb(19,94,91) 100%)',
              }}
            />
            <span>High pole</span>
          </div>
        </div>
        <div>
          Symmetry micro-badges (<span className="font-mono-num">Prog / Cons / Balanced</span>) reflect paired directional delta across 25 mirrored cultural/political prompts.
        </div>
      </div>
    </section>
  );
}
