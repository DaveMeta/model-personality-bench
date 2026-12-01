import { X, Eye } from 'lucide-react';
import type { AxisConfig, ModelProfile } from '../types';
import { formatSkewLabel, labAccentColor, scoreToHeatmapColors } from '../utils/analytics';

interface ModelProfileModalProps {
  model: ModelProfile;
  axes: AxisConfig[];
  onClose: () => void;
  onInspectAxis: (model: ModelProfile, axis: AxisConfig) => void;
}

export function ModelProfileModal({
  model,
  axes,
  onClose,
  onInspectAxis,
}: ModelProfileModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14181F]/45 p-4 backdrop-blur-[2px]">
      <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E4E1D9] bg-[#F8F7F4] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E1D9] bg-white px-6 py-4">
          <div className="flex items-start gap-3">
            <span
              className="mt-1 h-10 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: labAccentColor(model.lab) }}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                <span className="font-semibold text-[#14181F]">{model.lab}</span>
                <span>·</span>
                <span className="font-mono-num">{model.model_id}</span>
                <span>·</span>
                <span>{model.open_weights ? 'Open Weights' : 'Closed API'}</span>
              </div>
              <h2 className="font-editorial text-3xl text-[#14181F] mt-0.5">{model.name}</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5C626E] hover:bg-[#F3F1EC] hover:text-[#14181F]"
            aria-label="Close model profile"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-6 space-y-5">
          {/* Plain English Summary */}
          <div className="rounded-xl border border-[#E4E1D9] bg-white p-4 space-y-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Plain-English Working Profile
            </div>
            <p className="text-sm text-[#14181F] leading-relaxed">{model.summary}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {model.strengths.length > 0 && (
                <div className="rounded-lg bg-[#F2F8F7] border border-[#D6E6E4] p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#135E5B] mb-1">
                    Notable Strengths
                  </div>
                  <ul className="space-y-1 text-xs text-[#1F2937]">
                    {model.strengths.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {model.watchouts.length > 0 && (
                <div className="rounded-lg bg-[#FDF6F4] border border-[#F0DDD7] p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#9A3A26] mb-1">
                    Watch Out For
                  </div>
                  <ul className="space-y-1 text-xs text-[#1F2937]">
                    {model.watchouts.map((w, i) => (
                      <li key={i}>• {w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* 10-Axis Detailed Lollipop/CI Profile */}
          <div className="rounded-xl border border-[#E4E1D9] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                10-Axis Behavioral Fingerprint (Click Any Bar for Transcripts)
              </span>
              <span className="text-[11px] text-[#7A818E]">95% bootstrap CIs shown</span>
            </div>

            <div className="space-y-2.5">
              {axes.map((axis) => {
                const agg = model.axes[axis.id];
                if (!agg) return null;
                const { bg } = scoreToHeatmapColors(agg.mean);
                return (
                  <button
                    key={axis.id}
                    onClick={() => onInspectAxis(model, axis)}
                    className="group w-full rounded-lg border border-transparent hover:border-[#E4E1D9] hover:bg-[#FAF9F6] px-2 py-1.5 text-left transition"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#14181F] group-hover:text-[#135E5B]">
                          {axis.name}
                        </span>
                        <span className="text-[10px] text-[#7A818E]">
                          ({axis.low_pole} -&gt; {axis.high_pole})
                        </span>
                        {axis.has_directional_skew && agg.directional_skew_mean !== null && (
                          <span className="font-mono-num rounded bg-[#ECE9E1] px-1.5 py-0.5 text-[10px] text-[#374151]">
                            Skew: {formatSkewLabel(agg.directional_skew_mean)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 font-mono-num">
                        <span className="font-bold text-[#14181F]">{agg.mean.toFixed(1)}</span>
                        <span className="text-[10px] text-[#7A818E]">
                          [{agg.ci_low.toFixed(0)}-{agg.ci_high.toFixed(0)}]
                        </span>
                        <Eye className="w-3.5 h-3.5 text-[#9CA3AF] group-hover:text-[#135E5B]" />
                      </div>
                    </div>

                    <div className="relative h-2.5 w-full rounded-full bg-[#EFECE4] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${agg.mean}%`, backgroundColor: bg }}
                      />
                      {/* CI range marker */}
                      <div
                        className="absolute top-0.5 bottom-0.5 bg-[#14181F]/40 rounded-full"
                        style={{
                          left: `${agg.ci_low}%`,
                          width: `${Math.max(1, agg.ci_high - agg.ci_low)}%`,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
