import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type {
  AxisConfig,
  ModelProfile,
  UserWorkstyleProfile,
  WorkstyleMatcherConfig,
  WorkstylePreset,
} from '../types';
import { buildWorkstyleFromAnswers, computeWorkstyleCompatibility, fieldMedians } from '../utils/analytics';
import { DISPLAY } from '../config';
import { noBreakHyphens } from '../utils/scales';
import { LabBadge, ModelWithMark } from './LabMark';
import {
  AxisTip,
  DataTable,
  Panel,
  Segmented,
  Select,
  downloadText,
  toCsv,
  useElementWidth,
  type PanelView,
  type TableColumn,
} from './ui';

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

type Mode = 'scenarios' | 'targets';
type Source = { kind: 'preset'; id: string } | { kind: 'answers' } | { kind: 'targets' };

interface Ranked {
  model: ModelProfile;
  fit: ReturnType<typeof computeWorkstyleCompatibility>;
}

const presetProfile = (p: WorkstylePreset): UserWorkstyleProfile => ({
  label: p.name,
  targets: { ...p.targets },
  weights: { ...p.weights },
});

const fmtNum = (v: number, digits = 1) =>
  v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Signed with a true minus. */
const fmtGap = (v: number) => {
  const r = Math.abs(v).toFixed(1);
  if (r === '0.0') return '0.0';
  return v > 0 ? `+${r}` : `−${r}`;
};

/**
 * Weight given to a target the reader sets on an unset measure. It is the formula's own default weight
 * (stats.py and computeWorkstyleCompatibility read a missing weight as 1.0).
 */
const NEW_TARGET_WEIGHT = 1.0;

/** Fit scale: gridlines at least this far apart, and tick labels at least this far apart, in px. */
const GRID_MIN_PX = 24;
const LABEL_MIN_PX = 40;

/**
 * Gridlines at round values on the fit scale, and the subset that gets a label. Labels sit centred on their
 * gridline; any label that would crowd its neighbour is dropped (the 100 at the right end is kept first).
 */
function fitTicks(min: number, width: number): { grid: number[]; labels: number[] } {
  const span = 100 - min;
  const px = (v: number) => ((v - min) / span) * width;
  const step = [5, 10, 25, 50].find((s) => (s / span) * width >= GRID_MIN_PX) ?? span;
  const grid: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= 100; v += step) grid.push(v);
  if (grid[0] !== min) grid.unshift(min);
  const labels: number[] = [];
  for (let i = grid.length - 1; i >= 0; i--) {
    const last = labels[labels.length - 1];
    if (last === undefined || px(last) - px(grid[i]) >= LABEL_MIN_PX) labels.push(grid[i]);
  }
  return { grid, labels: labels.reverse() };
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
  const [view, setView] = useState<PanelView>('chart');
  const [mode, setMode] = useState<Mode>('scenarios');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [source, setSource] = useState<Source | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showMath, setShowMath] = useState(false);

  // When the target is cleared elsewhere on the page (the nav's "clear"), reset local inputs too.
  const [prevActive, setPrevActive] = useState(activeWorkstyle);
  if (prevActive !== activeWorkstyle) {
    setPrevActive(activeWorkstyle);
    if (!activeWorkstyle) {
      setAnswers({});
      setSource(null);
    }
  }

  const firstPreset = matcher.presets[0];
  const defaultProfile = useMemo(() => (firstPreset ? presetProfile(firstPreset) : null), [firstPreset]);
  const profile = activeWorkstyle ?? defaultProfile;

  const effectiveSource: Source | null = activeWorkstyle
    ? source ??
      (matcher.presets.find((p) => p.name === activeWorkstyle.label)
        ? { kind: 'preset', id: matcher.presets.find((p) => p.name === activeWorkstyle.label)!.id }
        : { kind: 'targets' })
    : null;

  const ranked = useMemo<Ranked[]>(() => {
    if (!profile) return [];
    return models
      .map((model) => ({ model, fit: computeWorkstyleCompatibility(model, profile) }))
      .sort((a, b) => b.fit.score - a.fit.score || a.model.name.localeCompare(b.model.name));
  }, [models, profile]);

  const selected = ranked.find((r) => r.model.model_id === selectedId) ?? ranked[0];
  const answeredCount = matcher.questions.filter((q) => answers[q.id] !== undefined).length;
  const medians = useMemo(() => fieldMedians(models, axes), [models, axes]);
  /** False when no measure has both a target and a weight above 0: then there is no fit to rank. */
  const anyCounted = ranked.some((r) => r.fit.denominator > 0);
  const best = anyCounted ? ranked[0] : null;

  // Opening the math scrolls it into view, inside the sticky ranking column or on the page.
  const mathRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (showMath && selectedId) mathRef.current?.scrollIntoView({ block: 'nearest' });
  }, [showMath, selectedId]);

  /* ---------------- actions ---------------- */

  const applyPreset = (p: WorkstylePreset) => {
    setAnswers({});
    setSource({ kind: 'preset', id: p.id });
    onApplyWorkstyle(presetProfile(p));
  };

  const answer = (questionId: string, optionIdx: number) => {
    const next = { ...answers, [questionId]: optionIdx };
    setAnswers(next);
    setSource({ kind: 'answers' });
    const n = matcher.questions.filter((q) => next[q.id] !== undefined).length;
    const built = buildWorkstyleFromAnswers(matcher.questions, next, axes);
    onApplyWorkstyle({ ...built, label: `Your answers, ${n} of ${matcher.questions.length} scenarios` });
  };

  const editTargets = (edit: (next: UserWorkstyleProfile) => void) => {
    if (!profile) return;
    const next: UserWorkstyleProfile = {
      label: 'Your targets',
      targets: { ...profile.targets },
      weights: { ...profile.weights },
    };
    edit(next);
    setSource({ kind: 'targets' });
    onApplyWorkstyle(next);
  };

  const setTargetValue = (axisId: string, value: number) =>
    editTargets((n) => {
      n.targets[axisId] = value;
      if (n.weights[axisId] === undefined) n.weights[axisId] = NEW_TARGET_WEIGHT;
    });

  const setWeight = (axisId: string, value: number) =>
    editTargets((n) => {
      n.weights[axisId] = value;
    });

  const setToMedian = (axisId: string) =>
    editTargets((n) => {
      n.targets[axisId] = Math.round(medians[axisId]);
      n.weights[axisId] = NEW_TARGET_WEIGHT;
    });

  const unsetTarget = (axisId: string) =>
    editTargets((n) => {
      delete n.targets[axisId];
      delete n.weights[axisId];
    });

  const clear = () => {
    setAnswers({});
    setSource(null);
    onClearWorkstyle();
  };

  const showOnHeatmap = () => {
    if (!activeWorkstyle && profile && firstPreset) {
      setSource({ kind: 'preset', id: firstPreset.id });
      onApplyWorkstyle(profile);
    }
    onViewOnHeatmap();
  };

  const selectRow = (id: string) => {
    setSelectedId(id);
    setShowMath(true);
  };

  /* ---------------- state line ---------------- */

  let stateText: string;
  if (!effectiveSource) {
    stateText = firstPreset ? `${firstPreset.name} (preset)` : 'no target';
  } else if (effectiveSource.kind === 'preset') {
    const p = matcher.presets.find((x) => x.id === effectiveSource.id);
    stateText = `${p?.name ?? activeWorkstyle?.label ?? ''} (preset)`;
  } else if (effectiveSource.kind === 'answers') {
    stateText = `your answers, ${answeredCount} of ${matcher.questions.length} scenarios`;
  } else {
    stateText = 'your targets';
  }

  /* Headline: describes the chart (manual §4). The best fit is the share card's headline and post text. */
  const title = 'Model fit by workstyle';
  const forWhom = !effectiveSource
    ? firstPreset?.name ?? null
    : effectiveSource.kind === 'preset'
      ? matcher.presets.find((x) => x.id === effectiveSource.id)?.name ?? null
      : 'your answers';
  const shareHeadline = best
    ? `Best fit for ${forWhom === 'your answers' ? 'how you work' : forWhom ?? 'your target'}: ${best.model.name}, fit ${best.fit.score.toFixed(1)} of 100`
    : title;

  /* ---------------- downloads and table ---------------- */

  const csv = () => {
    const header = ['rank', 'model', 'model_id', 'lab', 'open_weights', 'fit', 'sum_w_gap_sq', 'sum_w_100_sq', 'target'];
    const body = ranked.map((r, i) => [
      i + 1,
      r.model.name,
      r.model.model_id,
      r.model.lab,
      r.model.open_weights,
      r.fit.score,
      Math.round(r.fit.numerator * 100) / 100,
      r.fit.denominator,
      profile?.label ?? '',
    ]);
    downloadText(toCsv(header, body), 'model-personality-bench-fit.csv', 'text/csv;charset=utf-8');
  };

  const rankOf = new Map(ranked.map((r, i) => [r.model.model_id, i + 1]));
  const tableColumns: TableColumn<Ranked>[] = [
    { key: 'rank', label: 'Rank', numeric: true, value: (r) => rankOf.get(r.model.model_id) ?? 0 },
    {
      key: 'model',
      label: 'Model',
      value: (r) => r.model.name,
      format: (r) => (
        <ModelWithMark model={r.model}>
          <button type="button" className="text-left text-accent underline underline-offset-2" onClick={() => onSelectModel(r.model)}>
            {r.model.name}
          </button>
        </ModelWithMark>
      ),
    },
    { key: 'lab', label: 'Lab', value: (r) => r.model.lab },
    { key: 'weights', label: 'Weights', value: (r) => (r.model.open_weights ? 'open' : 'closed') },
    { key: 'fit', label: 'Fit', numeric: true, value: (r) => r.fit.score, format: (r) => r.fit.score.toFixed(1) },
    {
      key: 'num',
      label: 'Σ w·gap²',
      numeric: true,
      value: (r) => r.fit.numerator,
      format: (r) => fmtNum(r.fit.numerator),
    },
  ];

  const belowScale = ranked.some((r) => r.fit.score < DISPLAY.fitScaleMin);

  return (
    <Panel
      id="find-your-model"
      kicker="VI · Find your model"
      title={title}
      headlineText={shareHeadline}
      share={{ format: 'portrait' }}
      definition="How close each model's scores sit to a target you set, as a fit from 0 to 100. 100 means the model matches every target exactly."
      view={view}
      onView={setView}
      downloads={[{ label: 'CSV (ranking)', kind: 'data', run: csv }]}
      primary={
        profile ? (
          <Segmented
            label="How to set your target"
            value={mode}
            options={[
              ['scenarios', 'Answer scenarios'],
              ['targets', 'Set targets directly'],
            ]}
            onChange={setMode}
          />
        ) : undefined
      }
      legend={
        view === 'chart' && (
          <p className="max-w-[46rem]">
            Fit compares each model's score with your target on every measure you set, weighted by how much that
            measure matters to you. Measures without a target are not counted. Fit ignores the uncertainty in each model's
            scores, so small differences in fit between models don't mean much.
            {belowScale && ` Fits below ${DISPLAY.fitScaleMin} sit at the left edge as hollow dots.`} Select a model to
            see its arithmetic.
          </p>
        )
      }
    >
      {!profile ? (
        <p className="text-ink-2">The payload has no matcher presets, so there is nothing to rank against.</p>
      ) : (
        <>
          <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {/* ---------------- inputs ---------------- */}
            <div className="min-w-0">
              {/* Under 1024px the ranking sits below the inputs, so a sticky line keeps the result in view. */}
              <p
                aria-live="polite"
                className="sticky top-12 z-10 -mx-4 mb-4 border-b border-rule bg-paper px-4 py-2 text-[1rem] sm:-mx-6 sm:px-6 lg:hidden"
              >
                {best ? (
                  <>
                    <span className="text-ink-3">Best fit: </span>
                    <span className="inline-flex items-center gap-2 align-middle">
                      <LabBadge lab={best.model.lab} openWeights={best.model.open_weights} size={22} />
                      <span className="font-semibold">{best.model.name}</span>
                    </span>{' '}
                    <span className="num font-semibold">{best.fit.score.toFixed(1)}</span>
                  </>
                ) : (
                  <span className="text-ink-3">No measure has a target yet, so there is no best fit.</span>
                )}
              </p>
              <GroupLabel>Start from</GroupLabel>
              <ul className="seg-list mt-2">
                {matcher.presets.map((p) => {
                  // Until a choice is made the first preset drives the ranking, so it shows as selected.
                  const on = effectiveSource
                    ? effectiveSource.kind === 'preset' && effectiveSource.id === p.id
                    : p.id === firstPreset?.id;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => applyPreset(p)}
                        className="seg-item px-3 py-2"
                      >
                        <span className={`block text-[0.9375rem] text-ink ${on ? 'font-semibold' : 'font-medium'}`}>
                          {p.name}
                        </span>
                        <span className="block text-[0.875rem] leading-snug text-ink-2">{p.tagline}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-rule pt-4">
                <GroupLabel>{mode === 'scenarios' ? 'Scenarios' : 'Targets'}</GroupLabel>
                {mode === 'scenarios' && (
                  <span className="num text-[0.9375rem] text-ink-3">
                    {answeredCount} of {matcher.questions.length} answered
                  </span>
                )}
              </div>

              {mode === 'scenarios' ? (
                <ol className="mt-4 space-y-5">
                  {matcher.questions.map((q, qi) => (
                    <li key={q.id}>
                      <fieldset>
                        <legend className="text-[1rem] font-semibold leading-snug">
                          <span className="num mr-2 text-ink-3">{qi + 1}.</span>
                          {q.prompt}
                        </legend>
                        <div className="mt-1.5 space-y-1">
                          {q.options.map((opt, oi) => {
                            const checked = answers[q.id] === oi;
                            return (
                              <label
                                key={oi}
                                className={`flex cursor-pointer items-start gap-2.5 py-0.5 text-[0.9375rem] leading-snug ${
                                  checked ? 'text-ink' : 'text-ink-2 hover:text-ink'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`mpb-${q.id}`}
                                  checked={checked}
                                  onChange={() => answer(q.id, oi)}
                                  className="mt-[0.2rem] h-4 w-4 shrink-0 accent-ink"
                                />
                                <span className={checked ? 'font-semibold' : ''}>{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    </li>
                  ))}
                </ol>
              ) : null}
              {mode === 'scenarios' && (
                <div className="mt-6 border-t border-rule pt-4">
                  <GroupLabel>Targets in use</GroupLabel>
                  {effectiveSource?.kind === 'answers' && (
                    <p className="mt-1 text-[0.9375rem] text-ink-2">
                      A measure none of your answers touches is not set and not counted.
                    </p>
                  )}
                  <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-[0.9375rem] sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] sm:gap-x-6">
                    {axes.map((axis) => {
                      const t = profile.targets[axis.id];
                      return (
                        <div key={axis.id} className="contents">
                          <dt className="text-ink-2">{noBreakHyphens(axis.name)}</dt>
                          <dd className="num text-right">
                            {t === undefined ? (
                              <span className="text-ink-3">not set</span>
                            ) : (
                              <span className="font-semibold text-you">{Math.round(t)}</span>
                            )}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}
              {mode === 'targets' && (
                <div className="mt-4">
                  <p className="text-[0.9375rem] text-ink-2">
                    Drag the red mark to your target. Grey ticks are the models. Weight sets how much each measure
                    counts, from 0 (ignored) to 2.5. A measure that is not set is left out of the fit; Set starts it at
                    the median model with weight {NEW_TARGET_WEIGHT.toFixed(1)}.
                  </p>
                  <ul className="mt-3">
                    {axes.map((axis) => (
                      <TargetRow
                        key={axis.id}
                        axis={axis}
                        models={models}
                        median={medians[axis.id]}
                        target={profile.targets[axis.id]}
                        weight={profile.weights[axis.id]}
                        onTarget={(v) => setTargetValue(axis.id, v)}
                        onWeight={(v) => setWeight(axis.id, v)}
                        onSet={() => setToMedian(axis.id)}
                        onUnset={() => unsetTarget(axis.id)}
                      />
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* ---------------- ranking ---------------- */}
            <div className="min-w-0 lg:sticky lg:top-16 lg:-mx-2 lg:max-h-[calc(100vh-5rem)] lg:self-start lg:overflow-y-auto lg:px-2 lg:pb-2">
              <p className="text-[1rem]">
                <span className="text-ink-3">Ranking for: </span>
                <span className={`font-semibold ${effectiveSource ? 'text-you' : 'text-ink'}`}>{stateText}</span>
              </p>
              {!effectiveSource && firstPreset && (
                <p className="mt-0.5 text-[0.9375rem] text-ink-2">
                  This is the first preset, used until you choose one, answer a scenario or set a target. The rest of
                  the page stays unchanged until then.
                </p>
              )}

              <div className="mt-4">
                {!anyCounted ? (
                  <p className="text-[1rem] text-ink-2">
                    No measure has a target with a weight above 0, so there is no fit to rank. Set a target or answer a
                    scenario.
                  </p>
                ) : view === 'table' ? (
                  <DataTable caption="Fit of every model to your target" rows={ranked} columns={tableColumns} rowKey={(r) => r.model.model_id} initialSort={{ key: 'fit', desc: true }} />
                ) : (
                  <RankingPlot ranked={ranked} selectedId={showMath ? selected?.model.model_id ?? null : null} onProfile={onSelectModel} />
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[0.9375rem]">
                <button type="button" aria-expanded={showMath} disabled={!anyCounted} className="text-accent underline underline-offset-2 disabled:text-ink-3 disabled:no-underline" onClick={() => setShowMath(!showMath)}>
                  {showMath ? 'Hide the math' : 'Show the math'}
                </button>
                <button type="button" className="text-accent underline underline-offset-2" onClick={showOnHeatmap}>
                  Show on the heatmap
                </button>
                {activeWorkstyle && (
                  <button type="button" className="text-ink-2 underline underline-offset-2 hover:text-ink" onClick={clear}>
                    Clear
                  </button>
                )}
              </div>

              {showMath && anyCounted && selected && (
                <div ref={mathRef}>
                  <TheMath
                    ranked={selected}
                    all={ranked}
                    onPick={selectRow}
                    profile={profile}
                    axes={axes}
                    formula={matcher.formula.description}
                    onSelectCell={onSelectCell}
                    onProfile={onSelectModel}
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[0.84375rem] font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</div>;
}

/* ------------------------------------------------------------------ */
/* Direct target row: strip of models under a red-thumbed slider        */
/* ------------------------------------------------------------------ */

/** Half the slider thumb width, so ticks line up with the thumb's centre. */
const THUMB_INSET = 7;

function TargetRow({
  axis,
  models,
  median,
  target,
  weight,
  onTarget,
  onWeight,
  onSet,
  onUnset,
}: {
  axis: AxisConfig;
  models: ModelProfile[];
  /** Median model score on this measure; NaN when no model has one. */
  median: number;
  target: number | undefined;
  weight: number | undefined;
  onTarget: (v: number) => void;
  onWeight: (v: number) => void;
  onSet: () => void;
  onUnset: () => void;
}) {
  const field = models.map((m) => m.axes[axis.id]?.mean).filter((v): v is number => typeof v === 'number');
  const isSet = target !== undefined;
  // A target without a weight counts with the formula's default weight.
  const w = weight ?? NEW_TARGET_WEIGHT;
  const canSet = Number.isFinite(median);
  const h = 28;
  const action = 'text-[0.9375rem] text-accent underline underline-offset-2 disabled:text-ink-3 disabled:no-underline';
  return (
    <li className="border-b border-rule py-3 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className={`text-[1rem] font-semibold ${isSet ? 'text-ink' : 'text-ink-2'}`}>
          <AxisTip axis={axis}>{noBreakHyphens(axis.name)}</AxisTip>
        </span>
        <span className="flex items-baseline gap-x-3">
          {!isSet && <span className="text-[0.9375rem] text-ink-3">not set, not counted</span>}
          {isSet && w <= 0 && <span className="text-[0.9375rem] text-ink-3">weight 0, not counted</span>}
          {isSet ? (
            <button type="button" className={action} onClick={onUnset} aria-label={`Clear your target for ${axis.name}`}>
              Clear
            </button>
          ) : (
            <button
              type="button"
              className={action}
              onClick={onSet}
              disabled={!canSet}
              aria-label={`Set a target for ${axis.name} at the median model`}
            >
              Set
            </button>
          )}
        </span>
      </div>
      <div className="mt-1 grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-3">
        <div className="relative" style={{ height: h }}>
          <svg
            className="pointer-events-none absolute inset-y-0 block"
            style={{ left: THUMB_INSET, right: THUMB_INSET, width: `calc(100% - ${THUMB_INSET * 2}px)` }}
            height={h}
            viewBox={`0 0 100 ${h}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line x1={0} x2={100} y1={h / 2} y2={h / 2} stroke="#cfcfcf" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            {field.map((v, i) => (
              <line
                key={i}
                x1={v}
                x2={v}
                y1={h / 2 - 7}
                y2={h / 2 + 7}
                stroke={DISPLAY.colors.ink3}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {isSet ? (
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={target}
              onChange={(e) => onTarget(Number(e.target.value))}
              aria-label={`${axis.name}: your target, from 0 (${axis.low_pole}) to 100 (${axis.high_pole})`}
              className="rng rng-you absolute inset-0 h-full"
            />
          ) : canSet ? (
            // Unset: no thumb, only the strip of models. Clicking or dragging on it sets a target there. The
            // hidden thumb rests at the median model and shows, in neutral grey, only under keyboard focus.
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(median)}
              onChange={(e) => onTarget(Number(e.target.value))}
              aria-label={`${axis.name}: not set. Move to set a target, from 0 (${axis.low_pole}) to 100 (${axis.high_pole})`}
              className="rng absolute inset-0 h-full opacity-70 [&::-moz-range-thumb]:opacity-0 [&::-webkit-slider-thumb]:opacity-0 focus-visible:[&::-moz-range-thumb]:opacity-100 focus-visible:[&::-webkit-slider-thumb]:opacity-100"
            />
          ) : null}
        </div>
        <span className={`num text-right text-[1rem] ${isSet ? 'font-semibold text-you' : 'text-ink-3'}`}>
          {isSet ? Math.round(target) : '–'}
        </span>
      </div>
      <div className="mt-0.5 flex justify-between gap-3 pr-[3.25rem] text-[0.875rem] text-ink-3">
        <span>0 · {axis.low_pole}</span>
        <span className="text-right">{axis.high_pole} · 100</span>
      </div>
      {isSet && (
        <label className="mt-2 grid grid-cols-[auto_minmax(0,9rem)_2.5rem] items-center gap-x-3 text-[0.9375rem] text-ink-2">
          <span>Weight</span>
          <input
            type="range"
            min={0}
            max={2.5}
            step={0.1}
            value={w}
            onChange={(e) => onWeight(Number(e.target.value))}
            aria-label={`${axis.name}: weight`}
            className="rng"
          />
          <span className="num text-right text-ink">{w.toFixed(1)}</span>
        </label>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Ranking dot plot                                                     */
/* ------------------------------------------------------------------ */

/**
 * Row layout. Under 640px: name and fit on one line, the plot full width below it, the chevron at the end.
 * From 640px: name, plot, fit and chevron on one line, sharing columns through a subgrid.
 */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_1rem] gap-x-3 sm:grid-cols-[minmax(8rem,13rem)_minmax(0,1fr)_3rem_1rem] sm:items-center';
const INNER = 'grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-0.5 sm:col-span-3 sm:grid-cols-subgrid';
const PLOT = 'relative order-last col-span-2 block sm:order-none sm:col-span-1';

function RankingPlot({
  ranked,
  selectedId,
  onProfile,
}: {
  ranked: Ranked[];
  /** The model whose math is open, shown as the selected row. */
  selectedId: string | null;
  onProfile: (m: ModelProfile) => void;
}) {
  const min = DISPLAY.fitScaleMin;
  const [plotRef, plotWidth] = useElementWidth<HTMLDivElement>(300);
  const ticks = fitTicks(min, plotWidth);
  const pos = (v: number) => `${((Math.max(min, Math.min(100, v)) - min) / (100 - min)) * 100}%`;

  const grid = ticks.grid.map((t) => (
    <span key={t} className="absolute inset-y-0 w-px bg-grid" style={{ left: pos(t) }} aria-hidden="true" />
  ));

  return (
    <div data-share-target className="bg-paper">
      {/* scale */}
      <div className={`${ROW} pb-1`}>
        <div className={INNER}>
          <span className="text-[0.875rem] text-ink-3">Model</span>
          <div ref={plotRef} className={`${PLOT} h-5`}>
            {ticks.labels.map((t) => (
              <span
                key={t}
                className="num absolute top-0 -translate-x-1/2 text-[0.875rem] text-ink-3"
                style={{ left: pos(t) }}
              >
                {t}
              </span>
            ))}
          </div>
          <span className="text-right text-[0.875rem] text-ink-3">Fit</span>
        </div>
        <span />
      </div>

      {/* your target: a perfect fit by definition */}
      <div className={`${ROW} border-t border-rule py-1.5`}>
        <div className={INNER}>
          <span className="text-[1rem] font-semibold leading-tight text-you">Your target</span>
          <div className={`${PLOT} h-6`}>
            {grid}
            <span className="absolute top-1/2 h-px w-full bg-rule" aria-hidden="true" />
            <span
              className="absolute top-1/2 h-3 w-3 bg-you"
              style={{ left: pos(100), transform: 'translate(-50%, -50%) rotate(45deg)' }}
              aria-hidden="true"
            />
          </div>
          <span className="num text-right text-[1rem] font-semibold text-you">100.0</span>
        </div>
        <span />
      </div>

      <ol aria-label="Models ranked by fit">
        {ranked.map(({ model, fit }) => {
          const on = model.model_id === selectedId;
          const below = fit.score < min;
          return (
            <li key={model.model_id} className="border-t border-[#f0f0f0]">
              {/* The whole row opens the model drawer; the chevron shows on hover and keyboard focus. */}
              <button
                type="button"
                onClick={() => onProfile(model)}
                aria-label={`${model.name}, fit ${fit.score.toFixed(1)}. Open the profile.`}
                className={`${ROW} group min-h-10 w-full items-center py-1.5 text-left transition-colors duration-100 ${
                  on ? 'bg-[#ebe8e1]' : 'hover:bg-card-soft focus-visible:bg-card-soft'
                }`}
              >
                <span className={INNER}>
                <span className="flex min-w-0 items-center gap-2 text-[1rem] font-semibold leading-tight text-ink">
                  <LabBadge lab={model.lab} openWeights={model.open_weights} size={22} />
                  {model.name}
                </span>
                <span className={`${PLOT} h-6`}>
                  {grid}
                  <span className="absolute top-1/2 h-px w-full bg-rule" aria-hidden="true" />
                  <span
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink ${
                      on ? 'h-[13px] w-[13px]' : 'h-[11px] w-[11px]'
                    } ${below ? 'bg-paper' : 'bg-ink'}`}
                    style={{ left: pos(fit.score) }}
                    aria-hidden="true"
                  />
                </span>
                <span className="num text-right text-[1rem] font-semibold text-ink">{fit.score.toFixed(1)}</span>
                </span>
                <ChevronRight
                  size={16}
                  strokeWidth={2}
                  aria-hidden="true"
                  data-share-hide
                  className="self-start justify-self-end text-ink-2 opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:mt-0.5 sm:self-center"
                />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Show the math                                                        */
/* ------------------------------------------------------------------ */

function TheMath({
  ranked,
  all,
  onPick,
  profile,
  axes,
  formula,
  onSelectCell,
  onProfile,
}: {
  ranked: Ranked;
  /** Every ranked model, for the picker in the heading. */
  all: Ranked[];
  onPick: (id: string) => void;
  profile: UserWorkstyleProfile;
  axes: AxisConfig[];
  formula: string;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
  onProfile: (m: ModelProfile) => void;
}) {
  const { model, fit } = ranked;
  // One row per measure, in the payload's order. Counted rows carry the arithmetic the formula used.
  const rows = axes.map((axis) => {
    const target = profile.targets[axis.id];
    const agg = model.axes[axis.id];
    const g = fit.perAxisGaps.find((x) => x.axisId === axis.id);
    if (target === undefined) return { axis, kind: 'unset' as const };
    if (!agg) return { axis, kind: 'unmeasured' as const, target };
    if (!g) return { axis, kind: 'zero' as const, target, actual: agg.mean };
    const gap = agg.mean - target;
    return { axis, kind: 'counted' as const, target, actual: agg.mean, gap, weight: g.weight, contrib: g.weight * gap * gap };
  });
  const ratio = Math.sqrt(fit.numerator / fit.denominator);

  const th = 'border-b border-rule px-2 py-2 font-semibold whitespace-nowrap';
  const td = 'border-b border-[#f0f0f0] px-2 py-1.5';
  const note = `${td} whitespace-nowrap text-left text-ink-3`;

  return (
    <div className="mt-6 border-t border-rule pt-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="text-[1.125rem] font-semibold">The math for</h3>
        <Select
          label="Model for the math"
          value={model.model_id}
          options={all.map((r) => [r.model.model_id, r.model.name] as const)}
          onChange={onPick}
        />
        <button type="button" className="text-[0.9375rem] text-accent underline underline-offset-2" onClick={() => onProfile(model)}>
          Open profile
        </button>
      </div>
      <p className="mt-1 max-w-[46rem] text-[0.9375rem] text-ink-2">
        Gap is the model's score minus your target. Each gap is squared and multiplied by its weight. Select a measure
        to read the transcripts behind the model's score.
      </p>

      <div className="hscroll mt-3 border border-rule">
        <table className="w-full border-collapse text-[0.9375rem]">
          <thead className="bg-band">
            <tr>
              <th scope="col" className={`${th} text-left`}>Measure</th>
              <th scope="col" className={`${th} text-right`}>Target</th>
              <th scope="col" className={`${th} text-right`}>Model</th>
              <th scope="col" className={`${th} text-right`}>Gap</th>
              <th scope="col" className={`${th} text-right`}>Weight</th>
              <th scope="col" className={`${th} text-right`}>w·gap²</th>
              <th scope="col" className={`${th} text-right`}>Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.axis.id}>
                <td className={td}>
                  <button type="button" className="text-left text-accent underline underline-offset-2" onClick={() => onSelectCell(model, r.axis)}>
                    {noBreakHyphens(r.axis.name)}
                  </button>
                </td>
                {r.kind === 'unset' ? (
                  <td colSpan={6} className={note}>not set, not counted</td>
                ) : r.kind === 'unmeasured' ? (
                  <>
                    <td className={`${td} num text-right text-you`}>{Math.round(r.target)}</td>
                    <td colSpan={5} className={note}>no score for this model, not counted</td>
                  </>
                ) : r.kind === 'zero' ? (
                  <>
                    <td className={`${td} num text-right text-you`}>{Math.round(r.target)}</td>
                    <td className={`${td} num text-right`}>{r.actual.toFixed(1)}</td>
                    <td colSpan={4} className={note}>weight 0, not counted</td>
                  </>
                ) : (
                  <>
                    <td className={`${td} num text-right text-you`}>{Math.round(r.target)}</td>
                    <td className={`${td} num text-right`}>{r.actual.toFixed(1)}</td>
                    <td className={`${td} num text-right`}>{fmtGap(r.gap)}</td>
                    <td className={`${td} num text-right`}>{r.weight.toFixed(1)}</td>
                    <td className={`${td} num text-right`}>{fmtNum(r.contrib)}</td>
                    <td className={`${td} num text-right`}>{fit.numerator > 0 ? `${((r.contrib / fit.numerator) * 100).toFixed(0)}%` : '–'}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[0.9375rem] text-ink-2">Share is each measure's part of Σ w·gap².</p>

      <dl className="num mt-4 grid max-w-[30rem] grid-cols-[auto_1fr] gap-y-1 text-[1rem]">
        <dt className="text-ink-2">Σ w·gap²</dt>
        <dd className="pl-6 text-right">{fmtNum(fit.numerator)}</dd>
        <dt className="text-ink-2">Σ w·100²</dt>
        <dd className="pl-6 text-right">{fmtNum(fit.denominator)}</dd>
        <dt className="text-ink-2">Square root of Σ w·gap² ÷ Σ w·100²</dt>
        <dd className="pl-6 text-right">{ratio.toFixed(4)}</dd>
        <dt className="border-t border-rule pt-1 font-semibold">Fit = 100 × (1 − {ratio.toFixed(4)})</dt>
        <dd className="border-t border-rule pt-1 pl-6 text-right font-semibold">{fit.score.toFixed(1)}</dd>
      </dl>

      <p className="mt-4 text-[0.9375rem] text-ink-2">Formula, as the benchmark config states it:</p>
      <code className="term mt-1 block max-w-full whitespace-pre-wrap break-words border-l-2 border-rule pl-3 font-normal text-ink">{formula}</code>
    </div>
  );
}
