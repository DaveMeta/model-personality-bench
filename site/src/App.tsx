import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AxisConfig, LeaderboardPayload, ModelProfile, UserWorkstyleProfile } from './types';
import { DISPLAY } from './config';
import { PersonalityHeatmap } from './components/PersonalityHeatmap';
import { KeyFindingsSection } from './components/KeyFindingsSection';
import { RankingsAndFingerprints } from './components/RankingsAndFingerprints';
import { PersonalityMap2D } from './components/PersonalityMap2D';
import { WorkstyleMatcher } from './components/WorkstyleMatcher';
import { MethodSection } from './components/CompareAndMethodology';
import { TranscriptDrawer } from './components/TranscriptDrawer';
import { edgeFade, Hero, hscrollHidden, PAGE_SECTIONS } from './components/Hero';
import { CollectionWall } from './components/CollectionWall';
import { ModelPage } from './components/ModelPage';
import { RunContext, type RunInfo } from './components/ui';
import { loadPortraits, modelSlug, PortraitContext, type PortraitManifest } from './utils/portraits';

const CREDIT = { name: 'David Barthwell', url: 'https://davidbarthwell.com' } as const;
/** A section becomes active once its top passes this many px from the viewport top (just under the sticky nav). */
const NAV_ACTIVE_LINE = 96;

function modelFromHash(models: ModelProfile[]): ModelProfile | null {
  const match = location.hash.match(/^#model=([^&]+)$/);
  if (!match) return null;
  const wanted = decodeURIComponent(match[1]).toLowerCase();
  return models.find((m) => modelSlug(m.name) === wanted || m.model_id.toLowerCase() === wanted) ?? null;
}

function jumpTop() {
  window.scrollTo({ top: 0, behavior: 'instant' });
}

export function App() {
  const [data, setData] = useState<LeaderboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<PortraitManifest | null>(null);
  const [userWorkstyle, setUserWorkstyle] = useState<UserWorkstyleProfile | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ model: ModelProfile; axis: AxisConfig } | null>(null);
  const [selectedModel, setSelectedModel] = useState<ModelProfile | null>(null);
  const [activeSection, setActiveSection] = useState<string>(PAGE_SECTIONS[0].id);
  /** Where the list was scrolled when a model page opened, so "All models" returns there. */
  const listScroll = useRef<number | null>(null);
  const restoreScroll = useRef<number | 'collection' | null>(null);
  const current = useRef<ModelProfile | null>(null);
  current.current = selectedModel;
  const navItems = useRef<Record<string, HTMLAnchorElement | null>>({});

  useEffect(() => {
    fetch(DISPLAY.dataUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load leaderboard.json (HTTP ${res.status}).`);
        return res.json();
      })
      .then((json: LeaderboardPayload) => {
        setData(json);
        setSelectedModel(modelFromHash(json.models));
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
    // Portraits are optional: no manifest means placeholders, never an error.
    loadPortraits()
      .then(setManifest)
      .catch(() => setManifest(null));
  }, []);

  // #model=<slug> deep links, back/forward and hand-edited hashes.
  useEffect(() => {
    if (!data) return;
    const sync = () => {
      const found = modelFromHash(data.models);
      if (found && !current.current) listScroll.current = null;
      if (!found && current.current) restoreScroll.current = listScroll.current ?? 'collection';
      setSelectedModel(found);
      if (found) jumpTop();
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [data]);

  // Back on the list: return to where the reader was, or to the collection after a deep link.
  useLayoutEffect(() => {
    if (selectedModel || restoreScroll.current === null) return;
    const target = restoreScroll.current;
    restoreScroll.current = null;
    if (target === 'collection') document.getElementById('collection')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo({ top: target, behavior: 'instant' });
  }, [selectedModel]);

  // Active section from scroll position: the last section whose top has passed the sticky index. This is the
  // only place the active item is decided.
  useEffect(() => {
    if (!data || selectedModel) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = NAV_ACTIVE_LINE;
      let current: string = PAGE_SECTIONS[0].id;
      for (const { id } of PAGE_SECTIONS) {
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
  }, [data, selectedModel]);

  // On narrow screens the nav scrolls sideways: keep the active item in view.
  useEffect(() => {
    const el = navItems.current[activeSection];
    const bar = el?.parentElement;
    if (!el || !bar || bar.scrollWidth <= bar.clientWidth) return;
    const box = el.getBoundingClientRect();
    const view = bar.getBoundingClientRect();
    if (box.left >= view.left && box.right <= view.right) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [activeSection]);

  const goTo = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    history.replaceState(null, '', `#${id}`);
  }, []);

  const openModel = useCallback((model: ModelProfile) => {
    const hash = `#model=${modelSlug(model.name)}`;
    if (!current.current) {
      listScroll.current = window.scrollY;
      history.pushState(null, '', hash);
    } else {
      history.replaceState(null, '', hash);
    }
    setSelectedModel(model);
    jumpTop();
  }, []);

  const closeModel = useCallback(() => {
    restoreScroll.current = listScroll.current ?? 'collection';
    history.replaceState(null, '', '#collection');
    setSelectedModel(null);
  }, []);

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
        <h1 className="text-3xl font-bold tracking-[-0.02em]">The benchmark data did not load</h1>
        <p className="mt-3 text-ink-2">{error}</p>
        <p className="mt-2 text-ink-2">
          Check that <span className="font-semibold">site/public/data/leaderboard.json</span> exists, then reload the page.
        </p>
      </main>
    );
  }

  if (!data) {
    return <main className="mx-auto max-w-[40rem] px-6 py-24 text-ink-3">Loading the index…</main>;
  }

  const isPreview = Boolean(data.is_preview_fixture);
  const meta = data.run_metadata;

  const selectCell = (model: ModelProfile, axis: AxisConfig) => setSelectedCell({ model, axis });

  return (
    <RunContext.Provider value={run}>
      <PortraitContext.Provider value={manifest}>
      <div className="min-h-screen">
        {isPreview && (
          <div className="border-b border-[#e8d9a8] bg-[#fdf8e7] px-4 py-2 text-center text-[0.9375rem] leading-snug text-[#5c4a12]">
            <strong className="font-semibold">Preview data.</strong> These scores are placeholders built from the real v1
            prompts and configs. Live measurements replace them after “mpb run” and “mpb aggregate”.
          </div>
        )}

        {selectedModel ? (
          <ModelPage
            key={selectedModel.model_id}
            model={selectedModel}
            models={data.models}
            axes={data.axes}
            onBack={closeModel}
            onOpenModel={openModel}
            onInspectAxis={selectCell}
          />
        ) : (
          <>
            <Hero data={data} onOpenModel={openModel} onNav={goTo} />

            <nav aria-label="Sections" className="sticky top-0 z-30 border-y border-rule bg-stone/95 backdrop-blur-sm">
              <div
                className={`mx-auto flex max-w-[1240px] items-baseline gap-x-6 scroll-px-8 whitespace-nowrap px-4 pt-3 pb-2.5 min-[820px]:px-9 ${hscrollHidden}`}
                style={edgeFade}
              >
                {PAGE_SECTIONS.map(({ id, numeral, label }) => {
                  const active = activeSection === id;
                  return (
                    <a
                      key={id}
                      ref={(el) => {
                        navItems.current[id] = el;
                      }}
                      href={`#${id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        goTo(id);
                      }}
                      aria-current={active ? 'true' : undefined}
                      className={`border-b-2 pb-[3px] text-[0.9375rem] no-underline transition-colors duration-100 ${
                        active ? 'border-coral font-semibold text-ink' : 'border-transparent text-ink-2 hover:text-ink'
                      }`}
                    >
                      <span className="num mr-1.5 text-ink-3">{numeral}</span>
                      {label}
                    </a>
                  );
                })}
                {userWorkstyle && (
                  <span className="ml-auto pl-6 text-[0.9375rem] text-you">
                    {/^your\b/i.test(userWorkstyle.label) ? userWorkstyle.label : `Your target: ${userWorkstyle.label}`}{' '}
                    <button
                      type="button"
                      className="ml-1 text-ink-2 underline underline-offset-2 hover:text-ink"
                      onClick={() => setUserWorkstyle(null)}
                    >
                      clear
                    </button>
                  </span>
                )}
              </div>
            </nav>

            <main className="mx-auto max-w-[1240px] space-y-8 px-4 pt-10 min-[820px]:px-9">
              <CollectionWall models={data.models} axes={data.axes} onOpenModel={openModel} />
              <PersonalityHeatmap
                models={data.models}
                axes={data.axes}
                userWorkstyle={userWorkstyle}
                onSelectCell={selectCell}
                onSelectModel={openModel}
                onJumpToMatcher={() => goTo('find-your-model')}
              />
              <KeyFindingsSection models={data.models} axes={data.axes} onSelectModel={openModel} onSelectCell={selectCell} />
              <RankingsAndFingerprints
                models={data.models}
                axes={data.axes}
                onSelectModel={openModel}
                onSelectCell={selectCell}
              />
              <PersonalityMap2D
                models={data.models}
                axes={data.axes}
                pca2d={data.pca_2d}
                userWorkstyle={userWorkstyle}
                onSelectModel={openModel}
              />
              <WorkstyleMatcher
                matcher={data.workstyle_matcher}
                axes={data.axes}
                models={data.models}
                activeWorkstyle={userWorkstyle}
                onApplyWorkstyle={setUserWorkstyle}
                onClearWorkstyle={() => setUserWorkstyle(null)}
                onSelectModel={openModel}
                onSelectCell={selectCell}
                onViewOnHeatmap={() => goTo('heatmap')}
              />
              <MethodSection data={data} />
            </main>
          </>
        )}

        <footer className="mx-auto mt-14 max-w-[1240px] px-4 pb-9 text-[0.9375rem] text-ink-3 min-[820px]:px-9">
          <div className="flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-rule pt-6">
          <span>
            Model Personality Bench · {data.models.length} models{meta ? ` · ${meta.probes_total} tasks` : ''} · {DISPLAY.licence}
            {meta ? ` · run ${meta.run_id}, generated ${meta.generated_at}` : ''}
          </span>
          <span>
            A project by{' '}
            <a href={CREDIT.url} className="text-ink">
              {CREDIT.name}
            </a>
          </span>
          </div>
        </footer>

        {selectedCell && (
          <TranscriptDrawer model={selectedCell.model} axis={selectedCell.axis} isPreview={isPreview} onClose={closeCell} />
        )}
      </div>
      </PortraitContext.Provider>
    </RunContext.Provider>
  );
}
