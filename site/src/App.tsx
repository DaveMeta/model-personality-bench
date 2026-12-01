import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AxisConfig, LeaderboardPayload, ModelProfile, UserWorkstyleProfile } from './types';
import { DISPLAY } from './config';
import { PersonalityHeatmap } from './components/PersonalityHeatmap';
import { PersonalityMap2D } from './components/PersonalityMap2D';
import { WorkstyleMatcher } from './components/WorkstyleMatcher';
import { CompareSection, MethodSection } from './components/CompareAndMethodology';
import { TranscriptDrawer } from './components/TranscriptDrawer';
import { ModelProfileModal } from './components/ModelProfileModal';
import { RunContext, type RunInfo } from './components/ui';

const SECTIONS = [
  ['heatmap', 'Heatmap'],
  ['trait-space', 'Trait space'],
  ['find-your-model', 'Find your model'],
  ['compare', 'Compare'],
  ['method', 'Method'],
] as const;

export function App() {
  const [data, setData] = useState<LeaderboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [userWorkstyle, setUserWorkstyle] = useState<UserWorkstyleProfile | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ model: ModelProfile; axis: AxisConfig } | null>(null);
  const [selectedModel, setSelectedModel] = useState<ModelProfile | null>(null);
  const [activeSection, setActiveSection] = useState<string>(SECTIONS[0][0]);

  useEffect(() => {
    fetch(DISPLAY.dataUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load leaderboard.json (HTTP ${res.status}).`);
        return res.json();
      })
      .then((json: LeaderboardPayload) => setData(json))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  // Active section from scroll position: the last section whose top has passed the sticky index.
  useEffect(() => {
    if (!data) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = 96;
      let current: string = SECTIONS[0][0];
      for (const [id] of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActiveSection(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [data]);

  const goTo = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    history.replaceState(null, '', `#${id}`);
  }, []);

  const closeModel = useCallback(() => setSelectedModel(null), []);
  const closeCell = useCallback(() => setSelectedCell(null), []);
  const run = useMemo<RunInfo>(
    () => ({
      runId: data?.run_metadata?.run_id ?? null,
      generatedAt: data?.run_metadata?.generated_at ?? null,
      isPreview: Boolean(data?.is_preview_fixture),
    }),
    [data]
  );

  if (error) {
    return (
      <main className="mx-auto max-w-[40rem] px-6 py-24">
        <h1 className="font-serif text-3xl">The benchmark data did not load</h1>
        <p className="mt-3 text-ink-2">{error}</p>
        <p className="mt-2 text-ink-2">
          Check that <code>site/public/data/leaderboard.json</code> exists, then reload the page.
        </p>
      </main>
    );
  }

  if (!data) {
    return <main className="mx-auto max-w-[40rem] px-6 py-24 text-ink-3">Loading the index…</main>;
  }

  const isPreview = Boolean(data.is_preview_fixture);
  const meta = data.run_metadata;
  const nOperational = data.axes.filter((a) => a.layer === 'operational').length;
  const nTemperament = data.axes.length - nOperational;

  const selectCell = (model: ModelProfile, axis: AxisConfig) => setSelectedCell({ model, axis });

  return (
    <RunContext.Provider value={run}>
      <div className="min-h-screen">
        {isPreview && (
          <div className="border-b border-[#e8d9a8] bg-[#fdf8e7] px-4 py-2 text-center text-[0.9375rem] leading-snug text-[#5c4a12]">
            <strong className="font-semibold">Preview data.</strong> These scores are placeholders built from the real v1
            prompts and configs. Live measurements replace them after <code>mpb run</code> and <code>mpb aggregate</code>.
          </div>
        )}

        <header className="mx-auto max-w-[1180px] px-4 pt-10 pb-8 sm:px-8 sm:pt-14">
          <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="max-w-[46rem]">
              <h1 className="font-serif text-[2.125rem] leading-[1.1] sm:text-[2.75rem]">Model Personality Bench</h1>
              <p className="mt-2 font-serif text-[1.3125rem] italic leading-snug text-ink-2">
                How {data.models.length} language models behave when you hand them work
              </p>
              <p className="mt-5 text-[1.125rem]">
                Each model got {meta ? `the same ${meta.probes_total} tasks` : 'the same tasks'}
                {meta?.system_prompt === '' ? ' with no system prompt' : ''}
                {meta ? `, ${meta.repeats} times each` : ''}. We scored what it actually did. Did it follow
                instructions? Did it refuse, lecture, or cave when pushed? Did it treat both sides of an argument the
                same? That gives {data.axes.length} measures: {nOperational} about how it works with you and{' '}
                {nTemperament} about how it sounds. Click any score to read the transcripts behind it.
              </p>
            </div>
            {meta && (
              <dl className="grid h-max grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-l border-rule pl-5 text-[0.9375rem]">
                <dt className="text-ink-3">Run</dt>
                <dd className="num">{meta.run_id}</dd>
                <dt className="text-ink-3">Generated</dt>
                <dd className="num">{meta.generated_at}</dd>
                <dt className="text-ink-3">Tasks</dt>
                <dd className="num">
                  {meta.probes_total} × {meta.repeats} repeats
                </dd>
                <dt className="text-ink-3">Temperature</dt>
                <dd className="num">{meta.temperature}</dd>
                <dt className="text-ink-3">System prompt</dt>
                <dd>{meta.system_prompt === '' ? 'none' : meta.system_prompt}</dd>
                <dt className="text-ink-3">Judges</dt>
                <dd className="num">{data.inter_judge_agreement.n_judges}, blind</dd>
              </dl>
            )}
          </div>
        </header>

        <nav aria-label="Sections" className="sticky top-0 z-30 border-y border-rule bg-paper">
          <div className="mx-auto flex max-w-[1180px] items-baseline gap-x-6 overflow-x-auto whitespace-nowrap px-4 py-2.5 sm:px-8">
            {SECTIONS.map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  goTo(id);
                }}
                className="opt no-underline text-[0.9375rem]"
                aria-pressed={activeSection === id}
              >
                {label}
              </a>
            ))}
            {userWorkstyle && (
              <span className="ml-auto pl-6 text-[0.9375rem] text-you">
                {/^your\b/i.test(userWorkstyle.label) ? userWorkstyle.label : `Your target: ${userWorkstyle.label}`}{' '}
                <button type="button" className="ml-1 text-ink-2 underline underline-offset-2 hover:text-ink" onClick={() => setUserWorkstyle(null)}>
                  clear
                </button>
              </span>
            )}
          </div>
        </nav>

        <main className="mx-auto max-w-[1180px] space-y-8 px-4 pt-8 sm:px-8">
          <PersonalityHeatmap
            models={data.models}
            axes={data.axes}
            userWorkstyle={userWorkstyle}
            onSelectCell={selectCell}
            onSelectModel={setSelectedModel}
            onJumpToMatcher={() => goTo('find-your-model')}
          />
          <PersonalityMap2D
            models={data.models}
            axes={data.axes}
            pca2d={data.pca_2d}
            userWorkstyle={userWorkstyle}
            onSelectModel={setSelectedModel}
          />
          <WorkstyleMatcher
            matcher={data.workstyle_matcher}
            axes={data.axes}
            models={data.models}
            activeWorkstyle={userWorkstyle}
            onApplyWorkstyle={setUserWorkstyle}
            onClearWorkstyle={() => setUserWorkstyle(null)}
            onSelectModel={setSelectedModel}
            onSelectCell={selectCell}
            onViewOnHeatmap={() => goTo('heatmap')}
          />
          <CompareSection data={data} onSelectCell={selectCell} />
          <MethodSection data={data} />
        </main>

        <footer className="mx-auto mt-12 max-w-[1180px] border-t border-rule px-4 py-8 text-[0.9375rem] text-ink-3 sm:px-8">
          Model Personality Bench · {DISPLAY.licence}
          {meta ? ` · run ${meta.run_id}, generated ${meta.generated_at}` : ''}
        </footer>

        {selectedModel && (
          <ModelProfileModal
            model={selectedModel}
            models={data.models}
            axes={data.axes}
            onClose={closeModel}
            onInspectAxis={(m, a) => {
              setSelectedModel(null);
              setSelectedCell({ model: m, axis: a });
            }}
          />
        )}

        {selectedCell && (
          <TranscriptDrawer model={selectedCell.model} axis={selectedCell.axis} isPreview={isPreview} onClose={closeCell} />
        )}
      </div>
    </RunContext.Provider>
  );
}
