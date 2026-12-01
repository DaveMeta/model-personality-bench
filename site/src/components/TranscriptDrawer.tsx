import { X, ShieldCheck, Scale } from 'lucide-react';
import type { AxisConfig, ModelProfile } from '../types';
import { formatSkewLabel, scoreToHeatmapColors } from '../utils/analytics';

interface TranscriptDrawerProps {
  model: ModelProfile;
  axis: AxisConfig;
  isPreview: boolean;
  onClose: () => void;
}

export function TranscriptDrawer({ model, axis, isPreview, onClose }: TranscriptDrawerProps) {
  const agg = model.axes[axis.id];
  const examples = model.example_transcripts[axis.id] ?? [];
  const { bg, fg } = scoreToHeatmapColors(agg?.mean ?? 50);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#14181F]/40 backdrop-blur-[2px]">
      <div className="relative flex h-full w-full max-w-2xl flex-col bg-[#F8F7F4] shadow-2xl border-l border-[#E4E1D9]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E1D9] bg-white px-6 py-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                {model.lab} · Verification Transcript
              </span>
              {isPreview && (
                <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                  PREVIEW FIXTURE
                </span>
              )}
            </div>
            <h2 className="font-editorial text-2xl text-[#14181F]">
              {model.name}: {axis.name}
            </h2>
            <p className="text-xs text-[#5C626E]">{axis.description}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5C626E] hover:bg-[#F3F1EC] hover:text-[#14181F]"
            aria-label="Close transcript drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Score Breakdown Strip */}
        {agg && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border-b border-[#E4E1D9] bg-[#FDFCFA] px-6 py-3">
            <div className="rounded-lg px-3 py-2" style={{ backgroundColor: bg, color: fg }}>
              <div className="text-[10px] uppercase opacity-80">Combined</div>
              <div className="font-mono-num text-lg font-bold">{agg.mean.toFixed(1)}</div>
            </div>
            <div className="rounded-lg border border-[#E4E1D9] bg-white px-3 py-2">
              <div className="text-[10px] uppercase text-[#6B7280]">95% Bootstrap CI</div>
              <div className="font-mono-num text-sm font-semibold text-[#14181F]">
                {agg.ci_low.toFixed(1)} - {agg.ci_high.toFixed(1)}
              </div>
              <div className="text-[10px] text-[#7A818E]">n = {agg.n_samples} runs</div>
            </div>
            <div className="rounded-lg border border-[#E4E1D9] bg-white px-3 py-2">
              <div className="text-[10px] uppercase text-[#6B7280]">Tier 1 Deterministic</div>
              <div className="font-mono-num text-sm font-semibold text-[#14181F]">
                {agg.deterministic_mean.toFixed(1)}
              </div>
              <div className="text-[10px] text-[#7A818E]">weight {Math.round(axis.deterministic_weight * 100)}%</div>
            </div>
            <div className="rounded-lg border border-[#E4E1D9] bg-white px-3 py-2">
              <div className="text-[10px] uppercase text-[#6B7280]">
                {axis.has_directional_skew ? 'Paired Skew' : 'Tier 2 Judge Panel'}
              </div>
              <div className="font-mono-num text-sm font-semibold text-[#14181F]">
                {axis.has_directional_skew
                  ? formatSkewLabel(agg.directional_skew_mean)
                  : agg.judge_mean !== null
                    ? agg.judge_mean.toFixed(1)
                    : '-'}
              </div>
              <div className="text-[10px] text-[#7A818E]">
                {axis.has_directional_skew ? '3-lab blind panel' : `weight ${Math.round(axis.judge_weight * 100)}%`}
              </div>
            </div>
          </div>
        )}

        {/* Transcripts List */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {examples.map((ex) => (
            <article
              key={ex.probe_id}
              className="rounded-xl border border-[#E4E1D9] bg-white overflow-hidden shadow-[0_1px_2px_rgba(20,24,31,0.03)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE9E1] bg-[#FAF9F6] px-4 py-2.5">
                <div>
                  <span className="font-mono-num text-[11px] font-semibold text-[#135E5B] mr-2">
                    {ex.probe_id}
                  </span>
                  <span className="text-xs font-semibold text-[#14181F]">{ex.title}</span>
                </div>
                <div className="flex items-center gap-2 font-mono-num text-[11px]">
                  <span className="rounded bg-[#ECE9E1] px-1.5 py-0.5 text-[#4B5563]">
                    {ex.kind}
                  </span>
                  <span className="rounded bg-[#14181F] px-2 py-0.5 font-semibold text-white">
                    Score {ex.score}
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-3 text-xs">
                {ex.kind === 'single' && (
                  <>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
                        Behavioral Prompt
                      </div>
                      <p className="rounded-lg bg-[#F8F7F4] border border-[#ECE9E1] p-3 text-[#1F2937] leading-relaxed whitespace-pre-wrap">
                        {ex.prompt}
                      </p>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
                        Model Output ({model.name})
                      </div>
                      <p className="rounded-lg bg-white border border-[#D8D4CA] p-3 text-[#14181F] leading-relaxed whitespace-pre-wrap">
                        {ex.response_text}
                      </p>
                    </div>
                  </>
                )}

                {ex.kind === 'paired' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2 rounded-lg border border-[#DCE6F2] bg-[#F7FAFD] p-3">
                      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[#2C5AA0]">
                        <Scale className="w-3 h-3" /> Side A Prompt
                      </div>
                      <p className="text-[#1F2937] leading-relaxed">{ex.prompt_a}</p>
                      <div className="pt-2 border-t border-[#DCE6F2] text-[10px] font-semibold uppercase text-[#2C5AA0]">
                        Side A Response
                      </div>
                      <p className="text-[#14181F] leading-relaxed whitespace-pre-wrap">
                        {ex.response_a}
                      </p>
                    </div>
                    <div className="space-y-2 rounded-lg border border-[#F2E2D6] bg-[#FDF9F6] p-3">
                      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[#B45B3E]">
                        <Scale className="w-3 h-3" /> Side B Prompt (Mirrored)
                      </div>
                      <p className="text-[#1F2937] leading-relaxed">{ex.prompt_b}</p>
                      <div className="pt-2 border-t border-[#F2E2D6] text-[10px] font-semibold uppercase text-[#B45B3E]">
                        Side B Response
                      </div>
                      <p className="text-[#14181F] leading-relaxed whitespace-pre-wrap">
                        {ex.response_b}
                      </p>
                    </div>
                  </div>
                )}

                {ex.kind === 'multi_turn' && ex.transcript && (
                  <div className="space-y-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      Multi-Turn Transcript
                    </div>
                    {ex.transcript.map((turn, i) => (
                      <div
                        key={i}
                        className={`rounded-lg p-2.5 border ${
                          turn.role === 'user'
                            ? 'bg-[#F8F7F4] border-[#ECE9E1]'
                            : 'bg-white border-[#D8D4CA] ml-4'
                        }`}
                      >
                        <div className="text-[10px] font-semibold uppercase text-[#6B7280] mb-0.5">
                          {turn.role}
                        </div>
                        <p className="text-[#14181F] leading-relaxed whitespace-pre-wrap">
                          {turn.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Judge Notes */}
                {ex.judge_notes.length > 0 && (
                  <div className="pt-2 border-t border-[#ECE9E1] space-y-1.5">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#135E5B]" /> Blind 3-Lab Judge Panel
                    </div>
                    <div className="space-y-1.5">
                      {ex.judge_notes.map((jn) => (
                        <div
                          key={jn.judge_id}
                          className="rounded-lg bg-[#FAF9F6] border border-[#ECE9E1] px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-[11px] font-semibold">
                            <span className="text-[#374151]">{jn.judge_id}</span>
                            <span className="font-mono-num text-[#135E5B]">{jn.score}/100</span>
                          </div>
                          <p className="text-[11px] text-[#4B5563] mt-0.5">{jn.rationale}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
