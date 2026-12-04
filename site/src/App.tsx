import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { IntroBand } from './components/IntroBand';
import { CollectionWall } from './components/CollectionWall';
import { ModelDrawer } from './components/ModelDrawer';
import { RunContext, type RunInfo } from './components/ui';
import { loadPortraits, modelSlug, PortraitContext, type PortraitManifest } from './utils/portraits';

const CREDIT = { name: 'David Barthwell', url: 'https://davidbarthwell.com' } as const;
/** A section becomes active once its top passes this many px from the viewport top (just under the sticky nav). */
const NAV_ACTIVE_LINE = 96;

interface BootPayload {
  payload?: LeaderboardPayload;
  manifest?: PortraitManifest | null;
}

function readBoot(): BootPayload | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('mpb-boot');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as BootPayload;
  } catch {
    return null;
  }
}

const BOOT = readBoot();

function modelFromHash(models: ModelProfile[]): ModelProfile | null {
  const match = location.hash.match(/^#model=([^&]+)$/);
  if (!match) return null;
  const wanted = decodeURIComponent(match[1]).toLowerCase();
  return models.find((m) => modelSlug(m.name) === wanted || m.model_id.toLowerCase() === wanted) ?? null;
}

export function App() {
  const [data, setData] = useState<LeaderboardPayload | null>(() => BOOT?.payload ?? null);
  const [error, setError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<PortraitManifest | null>(() => BOOT?.manifest ?? null);
  const [userWorkstyle, setUserWorkstyle] = useState<UserWorkstyleProfile | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ model: ModelProfile; axis: AxisConfig } | null>(null);
  /** The model in the drawer. It stays set while the drawer slides out, so `drawerOpen` says whether it is open. */
  const [selectedModel, setSelectedModel] = useState<ModelProfile | null>(() =>
    BOOT?.payload ? modelFromHash(BOOT.payload.models) : null
  );
  const [drawerOpen, setDrawerOpen] = useState(() => Boolean(BOOT?.payload && modelFromHash(BOOT.payload.models)));
  const [activeSection, setActiveSection] = useState<string>(PAGE_SECTIONS[0].id);
  /** The page's hash before the drawer opened, put back when it closes. */
  const hashBeforeDrawer = useRef('');
  const open = useRef(false);
  open.current = drawerOpen;
  const navItems = useRef<Record<string, HTMLAnchorElement | null>>({});

  useEffect(() => {
    if (!BOOT?.payload) {
      fetch(DISPLAY.dataUrl)
        .then((res) => {
          if (!res.ok) throw new Error(`Could not load leaderboard.json (HTTP ${res.status}).`);
          return res.json();
        })
        .then((json: LeaderboardPayload) => {
          setData(json);
          const found = modelFromHash(json.models);
          setSelectedModel(found);
          setDrawerOpen(Boolean(found));
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
    }
    if (BOOT?.manifest === undefined) {
      // Portraits are optional: no manifest means placeholders, never an error.
      loadPortraits()
        .then(setManifest)
        .catch(() => setManifest(null));
    }
  }, []);

  // #model=<slug> deep links, section anchors (#find-your-model, #trait-space, etc.), and back/forward.
  useEffect(() => {
    if (!data) return;
    const scrollToSectionHash = (behavior: ScrollBehavior = 'instant') => {
      const h = location.hash;
      if (!h || h.startsWith('#model=')) return;
      const el = document.getElementById(decodeURIComponent(h.slice(1)));
      if (!el) return;
      requestAnimationFrame(() => {
        el.scrollIntoView({ block: 'start', behavior });
      });
    };

    // Initial load: jump straight to the target section without animating down from the top.
    scrollToSectionHash('instant');
    // Re-align once after ResizeObserver-sized charts and fonts settle above the target section.
    const settleTimer = window.setTimeout(() => scrollToSectionHash('instant'), 250);

    const sync = () => {
      const found = modelFromHash(data.models);
      if (found) {
        setSelectedModel(found);
        setDrawerOpen(true);
      } else {
        setDrawerOpen(false);
        scrollToSectionHash('smooth');
      }
    };
    window.addEventListener('hashchange', sync);
    return () => {
      window.clearTimeout(settleTimer);
      window.removeEventListener('hashchange', sync);
    };
  }, [data]);

  // Active section from scroll position: the last section whose top has passed the sticky index. This is the
  // only place the active item is decided.
  useEffect(() => {
    if (!data) return;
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
  }, [data]);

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

  // Opening pushes a history entry, so browser back closes the drawer; previous / next replace it.
  const openModel = useCallback((model: ModelProfile) => {
    const hash = `#model=${modelSlug(model.name)}`;
    if (!open.current) {
      hashBeforeDrawer.current = location.hash.startsWith('#model=') ? '' : location.hash;
      history.pushState(null, '', hash);
    } else {
      history.replaceState(null, '', hash);
    }
    setSelectedModel(model);
    setDrawerOpen(true);
  }, []);

  const closeModel = useCallback(() => {
    if (location.hash.startsWith('#model=')) {
      history.replaceState(null, '', hashBeforeDrawer.current || `${location.pathname}${location.search}`);
    }
    setDrawerOpen(false);
  }, []);

  const drawerExited = useCallback(() => setSelectedModel(null), []);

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

        <Hero data={data} onOpenModel={openModel} />

        <nav aria-label="Sections" className="sticky top-0 z-30 border-b border-ink/10 bg-stone/80 backdrop-blur-md backdrop-saturate-150">
          <div
            className={`mx-auto flex max-w-[1240px] items-stretch gap-x-6 scroll-px-8 whitespace-nowrap px-4 py-1 min-[820px]:items-baseline min-[820px]:px-9 min-[820px]:pt-3 min-[820px]:pb-2.5 ${hscrollHidden}`}
            style={edgeFade}
          >
            {PAGE_SECTIONS.map(({ id, label }) => {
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
                  className={`flex min-h-[40px] items-center border-b-2 pt-[3px] text-[0.9375rem] no-underline transition-colors duration-100 min-[820px]:block min-[820px]:min-h-0 min-[820px]:pt-0 min-[820px]:pb-[3px] ${
                    active ? 'border-coral font-semibold text-ink' : 'border-transparent text-ink-2 hover:text-ink'
                  }`}
                >
                  {label}
                </a>
              );
            })}
            {userWorkstyle && (
              <span className="ml-auto self-center pl-6 text-[0.9375rem] text-you min-[820px]:self-auto">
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

        <main className="mx-auto max-w-[1240px] space-y-12 px-4 pt-10 min-[820px]:space-y-16 min-[820px]:px-9 min-[820px]:pt-14">
          <IntroBand data={data} />
          <CollectionWall models={data.models} axes={data.axes} onOpenModel={openModel} />
          <KeyFindingsSection models={data.models} axes={data.axes} onSelectModel={openModel} onSelectCell={selectCell} />
          <PersonalityHeatmap
            models={data.models}
            axes={data.axes}
            userWorkstyle={userWorkstyle}
            onSelectCell={selectCell}
            onSelectModel={openModel}
            onJumpToMatcher={() => goTo('find-your-model')}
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
          <MethodSection data={data} />
        </main>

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

        {selectedModel && (
          <ModelDrawer
            model={selectedModel}
            open={drawerOpen}
            models={data.models}
            axes={data.axes}
            onClose={closeModel}
            onExited={drawerExited}
            onOpenModel={openModel}
            onInspectAxis={selectCell}
          />
        )}

        {selectedCell && (
          <TranscriptDrawer model={selectedCell.model} axis={selectedCell.axis} isPreview={isPreview} onClose={closeCell} />
        )}
      </div>
      </PortraitContext.Provider>
    </RunContext.Provider>
  );
}
