import { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, RotateCcw, Sliders, Sparkles } from 'lucide-react';
import type {
  AxisConfig,
  ModelProfile,
  UserWorkstyleProfile,
  WorkstyleMatcherConfig,
} from '../types';
import {
  buildWorkstyleFromAnswers,
  computeWorkstyleCompatibility,
  labAccentColor,
} from '../utils/analytics';

interface WorkstyleMatcherProps {
  matcher: WorkstyleMatcherConfig;
  axes: AxisConfig[];
  models: ModelProfile[];
  activeWorkstyle: UserWorkstyleProfile | null;
  onApplyWorkstyle: (profile: UserWorkstyleProfile) => void;
  onClearWorkstyle: () => void;
  onSelectModel: (model: ModelProfile) => void;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
  onViewOnHeatmap: () => void;
}

export function WorkstyleMatcher({
  matcher,
  axes,
  models,
  activeWorkstyle,
  onApplyWorkstyle,
  onClearWorkstyle,
  onSelectModel,
  onSelectCell,
  onViewOnHeatmap,
}: WorkstyleMatcherProps) {
  const [mode, setMode] = useState<'survey' | 'sliders'>('survey');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [showMath, setShowMath] = useState(false);

  const defaultProfile = useMemo<UserWorkstyleProfile>(() => {
    const first = matcher.presets[0];
    return {
      label: first?.name ?? 'Strict Operator',
      targets: { ...(first?.targets ?? {}) },
      weights: { ...(first?.weights ?? {}) },
    };
  }, [matcher.presets]);

  const workingProfile = activeWorkstyle ?? defaultProfile;

  const ranked = useMemo(() => {
    return models
      .map((model) => ({
        model,
        compat: computeWorkstyleCompatibility(model, workingProfile),
      }))
      .sort((a, b) => b.compat.score - a.compat.score);
  }, [models, workingProfile]);

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    const next = { ...answers, [questionId]: optionIdx };
    setAnswers(next);
    const derived = buildWorkstyleFromAnswers(matcher.questions, next, axes);
    onApplyWorkstyle(derived);
  };

  const handlePreset = (presetId: string) => {
    const p = matcher.presets.find((x) => x.id === presetId);
    if (!p) return;
    setAnswers({});
    onApplyWorkstyle({
      label: p.name,
      targets: { ...p.targets },
      weights: { ...p.weights },
    });
  };

  const handleSliderChange = (axisId: string, field: 'targets' | 'weights', value: number) => {
    const next: UserWorkstyleProfile = {
      label: 'Custom Sliders',
      targets: { ...workingProfile.targets },
      weights: { ...workingProfile.weights },
    };
    next[field][axisId] = value;
    onApplyWorkstyle(next);
  };

  const answeredCount = Object.keys(answers).length;
  const topMatch = ranked[0];

  return (
    <section className="space-y-5">
      {/* Header & Quick Presets */}
      <div className="rounded-2xl border border-[#E4E1D9] bg-white p-5 shadow-[0_1px_4px_rgba(20,24,31,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-editorial text-2xl text-[#14181F]">
              Workstyle Compatibility Matcher
            </h2>
            <p className="mt-1 text-xs text-[#5C626E] leading-relaxed">
              Answer concrete workstyle scenarios or tune the 10-axis sliders directly. Every target,
              weight, and distance formula is open and verifiable in{' '}
              <span className="font-mono-num text-[#14181F]">config/workstyle_matcher.yaml</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMode('survey')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === 'survey'
                  ? 'bg-[#14181F] text-[#F8F7F4]'
                  : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E8E5DC]'
              }`}
            >
              Scenario Survey ({answeredCount}/{matcher.questions.length})
            </button>
            <button
              onClick={() => setMode('sliders')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === 'sliders'
                  ? 'bg-[#135E5B] text-white'
                  : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E8E5DC]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" /> Direct 10-Axis Sliders
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {matcher.presets.map((preset) => {
            const isSelected = activeWorkstyle?.label === preset.name;
            return (
              <button
                key={preset.id}
                onClick={() => handlePreset(preset.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-[#135E5B] bg-[#EEF6F5]'
                    : 'border-[#E4E1D9] bg-[#FAF9F6] hover:border-[#C5C0B4]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#14181F]">{preset.name}</span>
                  {isSelected && <CheckCircle2 className="w-4 h-4 text-[#135E5B]" />}
                </div>
                <p className="mt-1 text-[11px] text-[#5C626E] leading-snug">{preset.tagline}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Inputs Left, Live Ranked Matches Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Survey or Sliders */}
        <div className="lg:col-span-6 space-y-3">
          {mode === 'survey' ? (
            matcher.questions.map((q, qIdx) => (
              <div
                key={q.id}
                className="rounded-xl border border-[#E4E1D9] bg-white p-4 space-y-2.5"
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-mono-num text-[11px] font-semibold text-[#135E5B]">
                    {String(qIdx + 1).padStart(2, '0')}
                  </span>
                  <p className="text-xs font-semibold text-[#14181F] leading-snug">{q.prompt}</p>
                </div>
                <div className="space-y-1.5">
                  {q.options.map((opt, optIdx) => {
                    const checked = answers[q.id] === optIdx;
                    return (
                      <button
                        key={optIdx}
                        onClick={() => handleSelectOption(q.id, optIdx)}
                        className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                          checked
                            ? 'border-[#135E5B] bg-[#EEF6F5] text-[#14181F] font-medium'
                            : 'border-[#ECE9E1] bg-[#FAF9F6] text-[#374151] hover:border-[#D4CFC3]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-[#E4E1D9] bg-white p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#14181F]">
                  Tune Target Score (0-100) &amp; Importance Weight (0-2.5)
                </span>
                <button
                  onClick={() => {
                    setAnswers({});
                    onClearWorkstyle();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-[#5C626E] hover:text-[#14181F]"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>
              {axes.map((axis) => {
                const targetVal = workingProfile.targets[axis.id] ?? 65;
                const weightVal = workingProfile.weights[axis.id] ?? 1.0;
                return (
                  <div key={axis.id} className="space-y-1.5 pb-3 border-b border-[#F0EDE6] last:border-b-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#14181F]">{axis.name}</span>
                      <span className="font-mono-num text-[11px] text-[#135E5B]">
                        target {Math.round(targetVal)} · weight {weightVal.toFixed(1)}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 gap-3 items-center">
                      <div className="col-span-8">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={targetVal}
                          onChange={(e) =>
                            handleSliderChange(axis.id, 'targets', Number(e.target.value))
                          }
                          className="w-full accent-[#135E5B]"
                        />
                        <div className="flex justify-between text-[10px] text-[#7A818E]">
                          <span>{axis.low_pole}</span>
                          <span>{axis.high_pole}</span>
                        </div>
                      </div>
                      <div className="col-span-4">
                        <input
                          type="range"
                          min={0}
                          max={2.5}
                          step={0.1}
                          value={weightVal}
                          onChange={(e) =>
                            handleSliderChange(axis.id, 'weights', Number(e.target.value))
                          }
                          className="w-full accent-[#4B5563]"
                        />
                        <div className="text-[10px] text-[#7A818E] text-right">importance</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Ranked Compatibility Results */}
        <div className="lg:col-span-6 space-y-4 lg:sticky lg:top-6">
          <div className="rounded-2xl border border-[#E4E1D9] bg-white p-5 shadow-[0_2px_10px_rgba(20,24,31,0.05)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#135E5B]">
                  Live Ranking · {workingProfile.label}
                </div>
                <h3 className="font-editorial text-xl text-[#14181F]">
                  Best Model Matches for Your Workstyle
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowMath(!showMath)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D8D4CA] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-[#374151] hover:bg-[#EFECE4]"
                >
                  <Calculator className="w-3.5 h-3.5" /> {showMath ? 'Hide Math' : 'Show Math'}
                </button>
                <button
                  onClick={onViewOnHeatmap}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#135E5B] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#0F4C4A]"
                >
                  <Sparkles className="w-3.5 h-3.5" /> View on Heatmap
                </button>
              </div>
            </div>

            {showMath && topMatch && (
              <div className="rounded-xl border border-[#DCE6E4] bg-[#F3F8F7] p-3 text-[11px] space-y-1.5">
                <div className="font-semibold text-[#135E5B]">Transparent Weighted L2 Similarity</div>
                <code className="block font-mono-num text-[10.5px] text-[#14181F] bg-white/80 rounded p-2 border border-[#D6E6E4]">
                  {matcher.formula.description}
                </code>
                <div className="font-mono-num text-[10.5px] text-[#3F6B68]">
                  Top match ({topMatch.model.name}): sum(w*(T-M)^2) ={' '}
                  {Math.round(topMatch.compat.numerator).toLocaleString()} /{' '}
                  {Math.round(topMatch.compat.denominator).toLocaleString()} -&gt;{' '}
                  <strong>{topMatch.compat.score}%</strong>
                </div>
              </div>
            )}

            {/* Top 5 Detailed Cards */}
            <div className="space-y-3">
              {ranked.slice(0, 6).map(({ model, compat }, rankIdx) => {
                const biggestGaps = [...compat.perAxisGaps]
                  .sort((a, b) => Math.abs(b.diff) * b.weight - Math.abs(a.diff) * a.weight)
                  .slice(0, 2);
                const closestAxes = [...compat.perAxisGaps]
                  .sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff))
                  .slice(0, 2);

                return (
                  <div
                    key={model.model_id}
                    className={`rounded-xl border p-3.5 transition ${
                      rankIdx === 0
                        ? 'border-[#135E5B] bg-[#F7FBFA]'
                        : 'border-[#ECE9E1] bg-[#FDFCFA]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        onClick={() => onSelectModel(model)}
                        className="flex items-center gap-2.5 text-left group"
                      >
                        <span className="font-mono-num text-xs font-bold text-[#6B7280] w-5">
                          #{rankIdx + 1}
                        </span>
                        <span
                          className="h-6 w-1 rounded-full"
                          style={{ backgroundColor: labAccentColor(model.lab) }}
                        />
                        <div>
                          <div className="text-sm font-semibold text-[#14181F] group-hover:text-[#135E5B]">
                            {model.name}
                          </div>
                          <div className="text-[10.5px] text-[#6B7280]">
                            {model.lab} · {model.open_weights ? 'Open weights' : 'Closed API'}
                          </div>
                        </div>
                      </button>

                      <div className="text-right">
                        <div className="font-mono-num text-lg font-bold text-[#135E5B]">
                          {compat.score.toFixed(1)}%
                        </div>
                        <div className="text-[10px] text-[#6B7280]">compatibility</div>
                      </div>
                    </div>

                    {/* Compatibility Bar */}
                    <div className="mt-2 h-1.5 w-full rounded-full bg-[#EAE6DC] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#135E5B]"
                        style={{ width: `${Math.min(100, Math.max(0, compat.score))}%` }}
                      />
                    </div>

                    {/* Closest & Biggest Friction Chips */}
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10.5px]">
                      {closestAxes.map((g) => {
                        const ac = axes.find((a) => a.id === g.axisId);
                        if (!ac) return null;
                        return (
                          <button
                            key={`fit-${g.axisId}`}
                            onClick={() => onSelectCell(model, ac)}
                            className="rounded-md bg-[#E6F2F0] px-2 py-0.5 text-[#135E5B] hover:bg-[#D5EAE7]"
                          >
                            Fits: {ac.short_name} ({g.actual} vs {g.target})
                          </button>
                        );
                      })}
                      {biggestGaps
                        .filter((g) => Math.abs(g.diff) >= 12)
                        .map((g) => {
                          const ac = axes.find((a) => a.id === g.axisId);
                          if (!ac) return null;
                          return (
                            <button
                              key={`gap-${g.axisId}`}
                              onClick={() => onSelectCell(model, ac)}
                              className="rounded-md bg-[#F7E8E3] px-2 py-0.5 text-[#9A3A26] hover:bg-[#F0D9D1]"
                            >
                              Gap: {ac.short_name} ({g.actual} vs {g.target})
                            </button>
                          );
                        })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
