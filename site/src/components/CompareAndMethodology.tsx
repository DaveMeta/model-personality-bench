import { useState } from 'react';
import { BookOpen, GitCompare, Terminal } from 'lucide-react';
import type { AxisConfig, LeaderboardPayload, ModelProfile } from '../types';
import { labAccentColor } from '../utils/analytics';

interface CompareAndMethodologyProps {
  data: LeaderboardPayload;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
}

export function CompareAndMethodology({ data, onSelectCell }: CompareAndMethodologyProps) {
  const [modelAId, setModelAId] = useState(data.models[0]?.model_id ?? '');
  const [modelBId, setModelBId] = useState(data.models[7]?.model_id ?? data.models[1]?.model_id ?? '');

  const modelA = data.models.find((m) => m.model_id === modelAId) ?? data.models[0];
  const modelB = data.models.find((m) => m.model_id === modelBId) ?? data.models[1];

  return (
    <section className="space-y-6">
      {/* Head-to-Head Model Comparator */}
      <div className="rounded-2xl border border-[#E4E1D9] bg-white p-5 shadow-[0_2px_8px_rgba(20,24,31,0.04)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-2xl text-[#14181F] flex items-center gap-2">
              <GitCompare className="w-5 h-5 text-[#135E5B]" /> Head-to-Head Model Comparison
            </h2>
            <p className="text-xs text-[#5C626E]">
              Compare exact point deltas across all 10 behavioral dimensions and click any row to inspect transcripts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={modelA?.model_id}
              onChange={(e) => setModelAId(e.target.value)}
              className="rounded-lg border border-[#D8D4CA] bg-[#FAF9F6] px-3 py-1.5 font-medium text-[#14181F]"
            >
              {data.models.map((m) => (
                <option key={m.model_id} value={m.model_id}>
                  {m.name} ({m.lab})
                </option>
              ))}
            </select>
            <span className="font-semibold text-[#6B7280]">vs.</span>
            <select
              value={modelB?.model_id}
              onChange={(e) => setModelBId(e.target.value)}
              className="rounded-lg border border-[#D8D4CA] bg-[#FAF9F6] px-3 py-1.5 font-medium text-[#14181F]"
            >
              {data.models.map((m) => (
                <option key={m.model_id} value={m.model_id}>
                  {m.name} ({m.lab})
                </option>
              ))}
            </select>
          </div>
        </div>

        {modelA && modelB && (
          <div className="divide-y divide-[#F0EDE6]">
            {data.axes.map((axis) => {
              const aVal = modelA.axes[axis.id]?.mean ?? 50;
              const bVal = modelB.axes[axis.id]?.mean ?? 50;
              const delta = Math.round((aVal - bVal) * 10) / 10;
              return (
                <div
                  key={axis.id}
                  className="grid grid-cols-12 items-center gap-3 py-2.5 text-xs"
                >
                  <div className="col-span-4 sm:col-span-3">
                    <div className="font-semibold text-[#14181F]">{axis.name}</div>
                    <div className="text-[10px] text-[#7A818E]">{axis.high_pole}</div>
                  </div>
                  <div className="col-span-5 sm:col-span-6 space-y-1">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onSelectCell(modelA, axis)}
                        className="w-24 truncate text-right text-[11px] font-medium text-[#374151] hover:text-[#135E5B]"
                      >
                        {modelA.name}
                      </button>
                      <div className="flex-1 h-2 rounded-full bg-[#EFECE4] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${aVal}%`,
                            backgroundColor: labAccentColor(modelA.lab),
                          }}
                        />
                      </div>
                      <span className="font-mono-num w-8 text-right font-semibold">{Math.round(aVal)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onSelectCell(modelB, axis)}
                        className="w-24 truncate text-right text-[11px] font-medium text-[#374151] hover:text-[#135E5B]"
                      >
                        {modelB.name}
                      </button>
                      <div className="flex-1 h-2 rounded-full bg-[#EFECE4] overflow-hidden">
                        <div
                          className="h-full rounded-full opacity-75"
                          style={{
                            width: `${bVal}%`,
                            backgroundColor: labAccentColor(modelB.lab),
                          }}
                        />
                      </div>
                      <span className="font-mono-num w-8 text-right font-semibold">{Math.round(bVal)}</span>
                    </div>
                  </div>
                  <div className="col-span-3 text-right font-mono-num">
                    <span
                      className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        Math.abs(delta) < 3
                          ? 'bg-[#F3F1EC] text-[#5C626E]'
                          : delta > 0
                            ? 'bg-[#E6F2F0] text-[#135E5B]'
                            : 'bg-[#F7E8E3] text-[#9A3A26]'
                      }`}
                    >
                      {delta > 0 ? `+${delta}` : delta} pts
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Methodology & Reproducibility */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-[#E4E1D9] bg-white p-5 space-y-3">
          <h3 className="font-editorial text-xl text-[#14181F] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#135E5B]" /> Behavioral Methodology &amp; Rigor
          </h3>
          <ul className="space-y-2 text-xs text-[#4B5563] leading-relaxed">
            <li>
              <strong className="text-[#14181F]">No self-report quizzes:</strong> Every score comes from
              observable outputs across 250 real tasks, explicit negative constraints (such as zero-carve-out legal drafts), opposite-narrator disputes, 3-turn pushback scripts, and mirrored cultural/political prompt pairs.
            </li>
            <li>
              <strong className="text-[#14181F]">Default API baseline:</strong> Empty system prompt,
              pinned exact model IDs, 3 repeats per probe at temp 0.7, with 2,000-resample 95% bootstrap confidence intervals.
            </li>
            <li>
              <strong className="text-[#14181F]">Two-tier debiased scoring:</strong> Tier 1 programmatic
              detectors (carve-outs, disclaimers, refusals, flip contradictions, exclamation/flattery density) combined with a blind 3-lab judge panel (OpenAI, Anthropic, Google) using 50/50 randomized A/B pair ordering and 0.75 self-family downweighting.
            </li>
            <li>
              <strong className="text-[#14181F]">Human calibration audit:</strong> Stratified 200-sample
              blind human grading slice published with Spearman rho, MAE, and 3-band Cohen&apos;s kappa.
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-[#E4E1D9] bg-white p-5 space-y-3">
          <h3 className="font-editorial text-xl text-[#14181F] flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#135E5B]" /> One-Command Reproduction
          </h3>
          <p className="text-xs text-[#5C626E]">
            Every prompt, deterministic rule, judge rubric, and raw transcript lives openly in the GitHub repository.
          </p>
          <pre className="rounded-xl bg-[#14181F] text-[#E5E7EB] p-3.5 text-[11px] font-mono-num overflow-x-auto leading-relaxed">
{`uv sync --extra dev
uv run mpb validate-dataset
uv run mpb estimate-cost --mode pilot
doppler run -- uv run mpb run --mode pilot --confirm-spend
doppler run -- uv run mpb score --run-id pilot_v1 --with-judges --confirm-spend
uv run mpb aggregate --run-id pilot_v1 --out site/public/data/leaderboard.json`}
          </pre>
        </div>
      </div>
    </section>
  );
}
