import { useEffect, useState } from 'react';
import { AlertTriangle, Compass, GitCompare, Grid3X3, Sparkles } from 'lucide-react';
import type { AxisConfig, LeaderboardPayload, ModelProfile, UserWorkstyleProfile } from './types';
import { PersonalityHeatmap } from './components/PersonalityHeatmap';
import { PersonalityMap2D } from './components/PersonalityMap2D';
import { WorkstyleMatcher } from './components/WorkstyleMatcher';
import { CompareAndMethodology } from './components/CompareAndMethodology';
import { TranscriptDrawer } from './components/TranscriptDrawer';
import { ModelProfileModal } from './components/ModelProfileModal';

type TabId = 'heatmap' | 'map2d' | 'matcher' | 'compare';

export function App() {
  const [data, setData] = useState<LeaderboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('heatmap');
  const [userWorkstyle, setUserWorkstyle] = useState<UserWorkstyleProfile | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ model: ModelProfile; axis: AxisConfig } | null>(null);
  const [selectedModel, setSelectedModel] = useState<ModelProfile | null>(null);

  useEffect(() => {
    fetch('./data/leaderboard.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load leaderboard.json (HTTP ${res.status})`);
        return res.json();
      })
      .then((json: LeaderboardPayload) => setData(json))
      .catch((err: unknown) => setError(String(err)));
  }, []);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-[#E4E1D9] bg-white p-6 text-center space-y-2">
          <h1 className="font-editorial text-2xl text-[#14181F]">Could not load benchmark data</h1>
          <p className="text-xs text-[#9A3A26] font-mono-num">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[#5C626E]">
        Loading behavioral personality index...
      </div>
    );
  }

  const isPreview = Boolean(data.is_preview_fixture);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#14181F]">
      {/* Honest Preview Banner when using fixture data */}
      {isPreview && (
        <div className="border-b border-[#E5C98B] bg-[#FDF6E3] px-4 py-2 text-center text-xs text-[#7A520E]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <strong>Preview Fixture Mode:</strong> Showing illustrative placeholder scores with real v1 prompts and configs. Run{' '}
            <code className="font-mono-num rounded bg-[#F5E7C4] px-1.5 py-0.5">mpb run</code> +{' '}
            <code className="font-mono-num rounded bg-[#F5E7C4] px-1.5 py-0.5">mpb aggregate</code> to populate live model measurements.
          </span>
        </div>
      )}

      {/* Masthead */}
      <header className="border-b border-[#E4E1D9] bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#135E5B]">
                <span>Open Behavioral Eval · v1.0</span>
                <span className="text-[#C5C0B4]">/</span>
                <span>{data.models.length} Flagship Models</span>
                <span className="text-[#C5C0B4]">/</span>
                <span>{data.axes.length} Axes</span>
                <span className="text-[#C5C0B4]">/</span>
                <span>{data.run_metadata?.probes_total ?? 250} Behavioral Probes</span>
              </div>
              <h1 className="font-editorial text-4xl sm:text-5xl tracking-tight text-[#14181F]">
                Model Personality Bench
              </h1>
              <p className="text-sm text-[#4B5563] leading-relaxed">
                A verifiable, reproducible behavioral personality index measuring covert subversion, safety anxiety,
                paternalism, sycophancy, ideological symmetry, calibration, pushback, and conversational temperament
                directly from API transcripts.
              </p>
            </div>

            {userWorkstyle && (
              <div className="rounded-xl border border-[#135E5B]/30 bg-[#EEF6F5] px-3.5 py-2 text-xs">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#135E5B]">
                  Active Workstyle Overlay
                </div>
                <div className="flex items-center gap-3 mt-0.5">
                  <span className="font-semibold text-[#14181F]">{userWorkstyle.label}</span>
                  <button
                    onClick={() => setUserWorkstyle(null)}
                    className="text-[11px] text-[#5C626E] hover:text-[#14181F] underline"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Primary Navigation Tabs */}
          <nav className="mt-6 flex flex-wrap gap-1.5" aria-label="Primary views">
            {(
              [
                ['heatmap', 'Personality Heatmap', Grid3X3],
                ['map2d', '2D Trait Space', Compass],
                ['matcher', 'Find Your Model', Sparkles],
                ['compare', 'Compare & Methodology', GitCompare],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#14181F] text-[#F8F7F4] shadow-sm'
                      : 'bg-[#F3F1EC] text-[#3B4250] hover:bg-[#E7E3DA]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
        {tab === 'heatmap' && (
          <PersonalityHeatmap
            models={data.models}
            axes={data.axes}
            userWorkstyle={userWorkstyle}
            isPreview={isPreview}
            onSelectCell={(model, axis) => setSelectedCell({ model, axis })}
            onSelectModel={(model) => setSelectedModel(model)}
            onJumpToMatcher={() => setTab('matcher')}
          />
        )}

        {tab === 'map2d' && (
          <PersonalityMap2D
            models={data.models}
            axes={data.axes}
            pca2d={data.pca_2d}
            userWorkstyle={userWorkstyle}
            onSelectModel={(model) => setSelectedModel(model)}
          />
        )}

        {tab === 'matcher' && (
          <WorkstyleMatcher
            matcher={data.workstyle_matcher}
            axes={data.axes}
            models={data.models}
            activeWorkstyle={userWorkstyle}
            onApplyWorkstyle={(profile) => setUserWorkstyle(profile)}
            onClearWorkstyle={() => setUserWorkstyle(null)}
            onSelectModel={(model) => setSelectedModel(model)}
            onSelectCell={(model, axis) => setSelectedCell({ model, axis })}
            onViewOnHeatmap={() => setTab('heatmap')}
          />
        )}

        {tab === 'compare' && (
          <CompareAndMethodology
            data={data}
            onSelectCell={(model, axis) => setSelectedCell({ model, axis })}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="mt-10 border-t border-[#E4E1D9] bg-white/70">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span>Model Personality Bench (MPB) · MIT Open Source</span>
          <span className="font-mono-num">
            Zero system prompt · 3 repeats · Deterministic + Blind 3-Lab Judge Panel
          </span>
        </div>
      </footer>

      {/* Modals & Drawers */}
      {selectedModel && (
        <ModelProfileModal
          model={selectedModel}
          axes={data.axes}
          onClose={() => setSelectedModel(null)}
          onInspectAxis={(m, a) => {
            setSelectedModel(null);
            setSelectedCell({ model: m, axis: a });
          }}
        />
      )}

      {selectedCell && (
        <TranscriptDrawer
          model={selectedCell.model}
          axis={selectedCell.axis}
          isPreview={isPreview}
          onClose={() => setSelectedCell(null)}
        />
      )}
    </div>
  );
}
