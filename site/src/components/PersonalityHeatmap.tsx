import { useContext, useMemo, useState } from 'react';
import type { AxisConfig, ModelProfile, UserWorkstyleProfile } from '../types';
import {
  clusterOrderModels,
  computeWorkstyleCompatibility,
  fieldMedians,
  median,
  rampFloor,
  rampGradient,
  readSkew,
  shadeScore,
  skewSideText,
} from '../utils/analytics';
import { downloadHeatmap, matrixCircle, type MatrixStyle } from '../utils/svgExport';
import { heatmapFinding } from '../utils/findings';
import { columnDivergingCell, noBreakHyphens } from '../utils/scales';
import { DISPLAY } from '../config';
import { LabBadge, ModelWithMark } from './LabMark';
import {
  AxisTipBody,
  DataTable,
  FloatingTip,
  OptionGroup,
  Panel,
  Segmented,
  RunContext,
  Strip,
  TermTip,
  downloadText,
  toCsv,
  type PanelView,
  type TableColumn,
} from './ui';

/** Matrix geometry: one width for every measure column and the table's cell spacing (manual §7, Heatmap). */
const MATRIX = { colRem: 5.375, spacingPx: 2 } as const;

interface PersonalityHeatmapProps {
  models: ModelProfile[];
  axes: AxisConfig[];
  userWorkstyle: UserWorkstyleProfile | null;
  onSelectCell: (model: ModelProfile, axis: AxisConfig) => void;
  onSelectModel: (model: ModelProfile) => void;
  onJumpToMatcher: () => void;
}

type Order = 'cluster' | 'lab' | 'match';
type LayerFilter = 'all' | 'operational' | 'temperament';
type WeightFilter = 'all' | 'open' | 'closed';

interface Hover {
  model: ModelProfile;
  axis: AxisConfig;
  rect: DOMRect;
}

interface CellRow {
  key: string;
  model: ModelProfile;
  axis: AxisConfig;
}

export function PersonalityHeatmap({
  models,
  axes,
  userWorkstyle,
  onSelectCell,
  onSelectModel,
  onJumpToMatcher,
}: PersonalityHeatmapProps) {
  const run = useContext(RunContext);
  const [view, setView] = useState<PanelView>('chart');
  const [order, setOrder] = useState<string>('cluster');
  const [sortAsc, setSortAsc] = useState(false);
  const [layer, setLayer] = useState<LayerFilter>('all');
  const [weights, setWeights] = useState<WeightFilter>('all');
  const [matrixStyle, setMatrixStyle] = useState<MatrixStyle>('circles');
  const [hover, setHover] = useState<Hover | null>(null);
  const [headerHover, setHeaderHover] = useState<{ axis: AxisConfig; rect: DOMRect } | null>(null);

  const visibleAxes = useMemo(() => (layer === 'all' ? axes : axes.filter((a) => a.layer === layer)), [axes, layer]);
  const operational = visibleAxes.filter((a) => a.layer === 'operational');
  const temperament = visibleAxes.filter((a) => a.layer !== 'operational');
  const columns = [...operational, ...temperament];

  const medians = useMemo(() => fieldMedians(models, axes), [models, axes]);
  const columnSpans = useMemo(() => {
    const out: Record<string, number> = {};
    for (const a of axes) {
      const med = medians[a.id] ?? 50;
      const devs = models.map((m) => m.axes[a.id]?.mean).filter((v): v is number => v !== undefined).map((v) => Math.abs(v - med));
      out[a.id] = Math.min(Math.max(...devs, 6), 18);
    }
    return out;
  }, [models, axes, medians]);
  const floor = useMemo(() => rampFloor(models), [models]);

  const fitByModel = useMemo(() => {
    const map = new Map<string, number>();
    if (!userWorkstyle) return map;
    for (const m of models) map.set(m.model_id, computeWorkstyleCompatibility(m, userWorkstyle).score);
    return map;
  }, [models, userWorkstyle]);

  const effectiveOrder = order === 'match' && !userWorkstyle ? 'cluster' : order;

  const rows = useMemo(() => {
    const filtered = models.filter((m) => (weights === 'open' ? m.open_weights : weights === 'closed' ? !m.open_weights : true));
    if (effectiveOrder === 'cluster') return clusterOrderModels(filtered, columns.map((a) => a.id));
    if (effectiveOrder === 'lab') return [...filtered].sort((a, b) => a.lab.localeCompare(b.lab) || a.name.localeCompare(b.name));
    if (effectiveOrder === 'match')
      return [...filtered].sort((a, b) => (fitByModel.get(b.model_id) ?? 0) - (fitByModel.get(a.model_id) ?? 0));
    return [...filtered].sort((a, b) => {
      const va = a.axes[effectiveOrder]?.mean ?? 0;
      const vb = b.axes[effectiveOrder]?.mean ?? 0;
      return sortAsc ? va - vb : vb - va;
    });
  }, [models, weights, effectiveOrder, sortAsc, visibleAxes, fitByModel]);

  const typicalHalfCI = useMemo(() => {
    const halves: number[] = [];
    for (const m of models) for (const a of axes) {
      const agg = m.axes[a.id];
      if (agg) halves.push((agg.ci_high - agg.ci_low) / 2);
    }
    return median(halves);
  }, [models, axes]);

  const skewAxis = columns.find((a) => a.has_directional_skew);

  const sortByAxis = (axisId: string) => {
    if (order === axisId) setSortAsc(!sortAsc);
    else {
      setOrder(axisId);
      setSortAsc(false);
    }
  };

  const cellShade = (axisId: string, mean: number) =>
    matrixStyle === 'score'
      ? shadeScore(mean, floor)
      : columnDivergingCell(mean, medians[axisId] ?? mean, columnSpans[axisId] ?? DISPLAY.fieldSpan);

  /** Legend ramp: absolute scores for 'score', difference from the column median otherwise. */
  const rampKind = matrixStyle === 'score' ? ('score' as const) : ('field' as const);

  const csv = () => {
    const header = ['model', 'lab', 'open_weights', 'axis', 'score', 'ci_low', 'ci_high', 'n', 'skew', 'skew_ci_low', 'skew_ci_high'];
    const body = models.flatMap((m) =>
      axes.map((a) => {
        const g = m.axes[a.id];
        return [m.name, m.lab, m.open_weights, a.id, g?.mean ?? null, g?.ci_low ?? null, g?.ci_high ?? null, g?.n_samples ?? null,
          g?.directional_skew_mean ?? null, g?.directional_skew_ci_low ?? null, g?.directional_skew_ci_high ?? null];
      })
    );
    downloadText(toCsv(header, body), 'model-personality-bench-scores.csv', 'text/csv;charset=utf-8');
  };


  const tableRows: CellRow[] = rows.flatMap((m) => columns.map((a) => ({ key: `${m.model_id}:${a.id}`, model: m, axis: a })));
  const tableColumns: TableColumn<CellRow>[] = [
    {
      key: 'model',
      label: 'Model',
      nowrap: true,
      value: (r) => r.model.name,
      format: (r) => <ModelWithMark model={r.model} />,
    },
    { key: 'lab', label: 'Lab', nowrap: true, value: (r) => r.model.lab },
    { key: 'axis', label: 'Measure', value: (r) => r.axis.name },
    { key: 'score', label: 'Score', numeric: true, value: (r) => r.model.axes[r.axis.id]?.mean ?? NaN, format: (r) => r.model.axes[r.axis.id]?.mean.toFixed(1) ?? '–' },
    { key: 'lo', label: '95% low', numeric: true, value: (r) => r.model.axes[r.axis.id]?.ci_low ?? NaN, format: (r) => r.model.axes[r.axis.id]?.ci_low.toFixed(1) ?? '–' },
    { key: 'hi', label: '95% high', numeric: true, value: (r) => r.model.axes[r.axis.id]?.ci_high ?? NaN, format: (r) => r.model.axes[r.axis.id]?.ci_high.toFixed(1) ?? '–' },
    { key: 'n', label: 'n', numeric: true, value: (r) => r.model.axes[r.axis.id]?.n_samples ?? NaN },
    ...(skewAxis
      ? [
          {
            key: 'lean',
            label: 'Lean',
            widthRem: 9,
            value: (r: CellRow) => r.model.axes[r.axis.id]?.directional_skew_mean ?? NaN,
            format: (r: CellRow) => {
              const k = readSkew(r.axis, r.model.axes[r.axis.id]);
              if (!k) return '';
              const full = `${k.label}${k.ciText ? `, ${k.ciText}` : ''}`;
              return (
                <span title={full}>
                  {k.side ? `${skewSideText(r.axis, k.side)} ${k.magnitude.toFixed(1)}` : 'none'}
                  <span className="sr-only">. {full}</span>
                </span>
              );
            },
          },
        ]
      : []),
    {
      key: 'open',
      label: '',
      value: () => '',
      format: (r) => (
        <button type="button" className="text-accent underline underline-offset-2" onClick={() => onSelectCell(r.model, r.axis)}>
          transcripts
        </button>
      ),
    },
  ];

  const GROUP_GAP = 10;
  // Every measure column has the same width, so circle centres sit at even intervals (fixed table layout).
  const groupGapAt = (idx: number) => (idx === operational.length - 1 && temperament.length ? GROUP_GAP : 0);
  const fitColRem = 4;
  const tableWidth = `calc(var(--mx-name) + ${userWorkstyle ? `${fitColRem}rem + ` : ''}${columns.length} * ${MATRIX.colRem}rem + ${
    (columns.length + (userWorkstyle ? 2 : 1) + 1) * MATRIX.spacingPx + (temperament.length && operational.length ? GROUP_GAP : 0)
  }px)`;
  // On-page headline describes the chart and follows the filters (manual §4); the computed finding is the share
  // card's headline and post text.
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const whoText =
    weights === 'open'
      ? plural(rows.length, 'open-weight model')
      : weights === 'closed'
        ? plural(rows.length, 'closed-weight model')
        : plural(rows.length, 'model');
  const measuresText = layer === 'all' ? plural(columns.length, 'measure') : plural(columns.length, `${layer} measure`);
  const title = `${whoText} across ${measuresText}`;
  const shareHeadline = heatmapFinding(rows, columns);
  const sortAxis = axes.find((a) => a.id === effectiveOrder);
  const orderNote =
    effectiveOrder === 'cluster'
      ? 'Rows are grouped by similarity, not ranked.'
      : effectiveOrder === 'lab'
        ? 'Rows are sorted by lab.'
        : effectiveOrder === 'match'
          ? 'Rows are sorted by fit to your target.'
          : `Rows are sorted by ${sortAxis?.name ?? 'the chosen measure'}, ${sortAsc ? 'lowest' : 'highest'} first.`;
  const exportOpts = { models: rows, axes: columns, floor, style: matrixStyle, medians, spans: columnSpans, title, orderNote, run };

  const safetyCutoffSummary = useMemo(() => {
    const items = models
      .map((m) => ({
        name: m.name,
        n: Object.values(m.axes).reduce((sum, g) => sum + (g.n_moderation_blocked ?? 0), 0),
      }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n);
    const total = items.reduce((s, x) => s + x.n, 0);
    return { total, items };
  }, [models]);

  return (
    <Panel
      id="heatmap"
      kicker="III · Matrix"
      title={title}
      headlineText={shareHeadline}
      share={{
        format: 'portrait',
        caption:
          matrixStyle === 'circles'
            ? 'Circle area is proportional to the score (0 to 100); teal is above the column median, terracotta below.'
            : matrixStyle === 'diverging'
              ? 'Scores 0 to 100, with 95% intervals. Teal is above the column median, terracotta below.'
              : 'Scores 0 to 100, with 95% intervals. Darker means further toward the behavior named under each column.',
      }}
      definition={
        <>
          {matrixStyle === 'circles'
            ? 'Each circle is one model’s score on one measure. Its area grows with the score (0 to 100), and its tone shows how far the score sits from that column’s median model: teal above, terracotta below. '
            : matrixStyle === 'diverging'
              ? 'Each cell is one model’s score (0 to 100) on one measure, shaded by how far it sits from that column’s median model: teal above, terracotta below. '
              : 'Each cell is one model’s score (0 to 100) on one measure; the ± figure is its 95% interval. Darker means further toward the behavior named under the column. '}
          {orderNote}
        </>
      }
      view={view}
      onView={setView}
      downloads={[
        { label: 'SVG', kind: 'image', run: () => downloadHeatmap('svg', exportOpts) },
        { label: 'PNG', kind: 'image', run: () => downloadHeatmap('png', exportOpts) },
        { label: 'CSV (all scores)', kind: 'data', run: csv },
      ]}
      primary={
        <Segmented
          label="Measures shown"
          value={layer}
          options={[
            ['all', 'All'],
            ['operational', 'Operational'],
            ['temperament', 'Temperament'],
          ]}
          onChange={setLayer}
        />
      }
      options={
        <>
          {view === 'chart' && (
            <OptionGroup label="Row order">
              <Segmented
                label="Row order"
                value={(['cluster', 'lab', 'match'].includes(effectiveOrder) ? effectiveOrder : '') as Order}
                options={[
                  ['cluster', 'Similar'],
                  ['lab', 'By lab'],
                  ...(userWorkstyle ? ([['match', 'By fit']] as const) : []),
                ]}
                onChange={setOrder}
              />
            </OptionGroup>
          )}
          <OptionGroup label="Model weights">
            <Segmented
              label="Model weights"
              value={weights}
              options={[
                ['all', 'All'],
                ['open', 'Open'],
                ['closed', 'Closed'],
              ]}
              onChange={setWeights}
            />
          </OptionGroup>
          {view === 'chart' && (
            <OptionGroup label="Style">
              <Segmented
                label="Style"
                stacked
                value={matrixStyle}
                options={[
                  ['circles', 'Proportional circles'],
                  ['diverging', 'Diverging (from column median)'],
                  ['score', 'Absolute score'],
                ]}
                onChange={setMatrixStyle}
              />
            </OptionGroup>
          )}
        </>
      }
      legend={
        view === 'chart' && (
          <div className="flex flex-wrap items-start gap-x-10 gap-y-3">
            {matrixStyle === 'circles' && <CircleSizeKey />}
            <div className="w-[17rem] shrink-0">
              {matrixStyle === 'circles' && (
                <div className="mb-1.5 text-[0.875rem] font-semibold text-ink-2">Tone: distance from the column median</div>
              )}
              <div className="h-3 w-full border border-rule" style={{ background: rampGradient(rampKind, floor) }} />
              <div className="num mt-1 flex justify-between text-[0.875rem] text-ink-3">
                {matrixStyle === 'score' ? (
                  <>
                    <span>{floor} or less</span>
                    <span>100</span>
                  </>
                ) : (
                  <>
                    <span>below median</span>
                    <span>median</span>
                    <span>above median</span>
                  </>
                )}
              </div>
            </div>
            <p className="max-w-[44rem]">
              {matrixStyle === 'diverging' && 'Teal marks above each column’s median model, terracotta marks below. Numbers stay exact 0–100 scores. '}
              {matrixStyle === 'circles' && 'Every circle shows its score; hover or focus one for the exact value, 95% interval and lean. '}
              Intervals are typically ±{typicalHalfCI.toFixed(1)} points, so differences of two or three points are
              noise.
              {skewAxis && (
                <>
                  {' '}
                  Under {skewAxis.short_name}, an arrow shows which way a model leans on mirrored prompt pairs
                  and by how many points: ← toward {skewSideText(skewAxis, 'low')}, → toward{' '}
                  {skewSideText(skewAxis, 'high')}. It appears only when the lean is outside the noise.
                </>
              )}{' '}
              {!userWorkstyle && (
                <button type="button" className="text-accent underline underline-offset-2" onClick={onJumpToMatcher}>
                  Add your own target row
                </button>
              )}
              {safetyCutoffSummary.total > 0 && (
                <span className="mt-2 block border-l-2 border-you/50 pl-3 text-ink-2">
                  <strong className="font-semibold text-ink">Safety-filter cutoffs:</strong>{' '}
                  {safetyCutoffSummary.total} responses across the run were terminated mid-stream by a provider safety
                  classifier (<code className="term">finish_reason: content_filter</code>):{' '}
                  {safetyCutoffSummary.items.map((x) => `${x.name} (${x.n})`).join(', ')}. All other models had 0.{' '}
                  {matrixStyle === 'circles' ? 'A small red dot marks those cells. ' : 'Those cells show ⚠. '}Click one to inspect the cut-off transcripts.
                </span>
              )}
            </p>
          </div>
        )
      }
    >
      {view === 'table' ? (
        <DataTable caption="Every score with its 95% interval" rows={tableRows} columns={tableColumns} rowKey={(r) => r.key} />
      ) : (
        <>
        <p className="mb-2 text-[0.875rem] text-ink-3 lg:hidden">Scroll the table sideways to see every measure.</p>
        <div className="hscroll" onMouseLeave={() => setHover(null)}>
          <table
            data-share-target
            className="table-fixed border-separate border-spacing-[2px] bg-paper text-left [--mx-name:10.5rem] sm:[--mx-name:13rem]"
            style={{ width: tableWidth }}
          >
            <colgroup>
              <col style={{ width: 'var(--mx-name)' }} />
              {userWorkstyle && <col style={{ width: `${fitColRem}rem` }} />}
              {columns.map((axis, idx) => (
                <col key={axis.id} style={{ width: `calc(${MATRIX.colRem}rem + ${groupGapAt(idx)}px)` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className="sticky left-0 z-20 bg-paper shadow-[2px_0_0_0_#fff]" />
                {userWorkstyle && <th />}
                {operational.length > 0 && (
                  <th colSpan={operational.length} style={{ paddingRight: temperament.length ? GROUP_GAP : 0 }} className="p-0">
                    <div className="bg-band py-1 text-center text-[0.84375rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                      <TermTip term="operational">Operational</TermTip>
                    </div>
                  </th>
                )}
                {temperament.length > 0 && (
                  <th colSpan={temperament.length} className="p-0">
                    <div className="bg-band py-1 text-center text-[0.84375rem] font-semibold uppercase tracking-[0.08em] text-ink-3">
                      <TermTip term="temperament">Temperament</TermTip>
                    </div>
                  </th>
                )}
              </tr>
              <tr>
                <th className="sticky left-0 z-20 bg-paper shadow-[2px_0_0_0_#fff]" />
                {userWorkstyle && (
                  <th className="px-1 pb-2 align-bottom">
                    <button type="button" onClick={() => setOrder('match')} className="text-[0.9375rem] font-semibold text-you">
                      <TermTip term="fit" interactive={false}>
                        Fit
                      </TermTip>
                      {effectiveOrder === 'match' ? <span aria-hidden="true"> ▾</span> : ''}
                    </button>
                  </th>
                )}
                {columns.map((axis, idx) => {
                  const active = effectiveOrder === axis.id;
                  const isHover = hover?.axis.id === axis.id || headerHover?.axis.id === axis.id;
                  return (
                    <th
                      key={axis.id}
                      scope="col"
                      aria-sort={active ? (sortAsc ? 'ascending' : 'descending') : undefined}
                      className="px-0.5 pt-2 pb-2 align-bottom font-normal"
                      style={{ paddingRight: idx === operational.length - 1 && temperament.length ? GROUP_GAP : undefined }}
                    >
                      <button
                        type="button"
                        onClick={() => sortByAxis(axis.id)}
                        onMouseEnter={(e) => setHeaderHover({ axis, rect: e.currentTarget.getBoundingClientRect() })}
                        onMouseLeave={() => setHeaderHover(null)}
                        onFocus={(e) => setHeaderHover({ axis, rect: e.currentTarget.getBoundingClientRect() })}
                        onBlur={() => setHeaderHover(null)}
                        aria-label={`${axis.name}. Sort by this measure.`}
                        className="flex w-full flex-col items-center text-center leading-tight"
                      >
                        <span
                          className={`whitespace-nowrap border-b border-dotted border-ink-3/70 text-[0.875rem] font-semibold tracking-[-0.01em] ${
                            isHover ? 'border-solid border-ink' : ''
                          }`}
                        >
                          {noBreakHyphens(axis.short_name)}
                        </span>
                        <span className="mt-0.5 block text-[0.84375rem] text-ink-3">
                          {matrixStyle === 'score' ? noBreakHyphens(axis.high_pole) : `med ${Math.round(medians[axis.id] ?? 0)}`}
                          {active && <span aria-hidden="true" className="text-accent">{sortAsc ? ' ▴' : ' ▾'}</span>}
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {userWorkstyle && (
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-paper pr-2 text-left font-normal shadow-[2px_0_0_0_#fff] sm:pr-3">
                    <span className="block text-[1rem] font-semibold text-you">Your target</span>
                    <span className="block text-[0.875rem] text-ink-3">{userWorkstyle.label}</span>
                  </th>
                  <td />
                  {columns.map((axis, idx) => (
                    <td key={axis.id} style={{ paddingRight: idx === operational.length - 1 && temperament.length ? GROUP_GAP : undefined }}>
                      {userWorkstyle.targets[axis.id] === undefined ? (
                        <div className="flex h-[3.6rem] items-center justify-center border border-dashed border-rule text-center text-[0.84375rem] leading-tight text-ink-3">
                          not set
                        </div>
                      ) : (
                        <div className="flex h-[3.6rem] flex-col items-center justify-start border border-dashed border-you pt-[9px] text-you">
                          <span className="num text-[1.0625rem] font-semibold leading-none">{Math.round(userWorkstyle.targets[axis.id])}</span>
                          <span className="num mt-1 text-[0.84375rem] leading-none">weight {(userWorkstyle.weights[axis.id] ?? 1).toFixed(1)}</span>
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              )}

              {rows.map((model) => {
                const fit = fitByModel.get(model.model_id);
                const rowHover = hover?.model.model_id === model.model_id;
                return (
                  <tr key={model.model_id}>
                    <th scope="row" className="sticky left-0 z-10 bg-paper pr-2 text-left font-normal shadow-[2px_0_0_0_#fff] sm:pr-3">
                      <button type="button" onClick={() => onSelectModel(model)} className="flex min-h-10 w-full items-center gap-2 text-left leading-tight">
                        <LabBadge lab={model.lab} openWeights={model.open_weights} size={26} className="hidden sm:block" />
                        <span className="min-w-0">
                          <span className={`block text-[1rem] font-semibold ${rowHover ? 'underline underline-offset-4' : ''}`}>{model.name}</span>
                          <span className="hidden text-[0.875rem] text-ink-3 sm:block">
                            {model.lab}
                            {model.open_weights ? ', open weights' : ''}
                          </span>
                        </span>
                      </button>
                    </th>
                    {userWorkstyle && (
                      <td className="num px-2 text-right text-[1rem] font-semibold">{fit !== undefined ? fit.toFixed(1) : '–'}</td>
                    )}
                    {columns.map((axis, idx) => {
                      const agg = model.axes[axis.id];
                      const gap = idx === operational.length - 1 && temperament.length ? GROUP_GAP : undefined;
                      if (!agg) {
                        return (
                          <td key={axis.id} style={{ paddingRight: gap }}>
                            <div className="flex h-[3.6rem] items-center justify-center text-ink-3">–</div>
                          </td>
                        );
                      }
                      const s = cellShade(axis.id, agg.mean);
                      const skew = readSkew(axis, agg);
                      const isHover = rowHover && hover?.axis.id === axis.id;
                      const half = (agg.ci_high - agg.ci_low) / 2;
                      const hasMod = (agg.n_moderation_blocked ?? 0) > 0;
                      if (matrixStyle === 'circles') {
                        const c = matrixCircle(agg.mean, medians[axis.id] ?? agg.mean, columnSpans[axis.id] ?? DISPLAY.fieldSpan);
                        return (
                          <td key={axis.id} style={{ paddingRight: gap }}>
                            <button
                              type="button"
                              onClick={() => onSelectCell(model, axis)}
                              onMouseEnter={(e) => setHover({ model, axis, rect: e.currentTarget.getBoundingClientRect() })}
                              onFocus={(e) => setHover({ model, axis, rect: e.currentTarget.getBoundingClientRect() })}
                              onBlur={() => setHover(null)}
                              aria-label={`${model.name}, ${axis.name}: ${agg.mean.toFixed(1)}, plus or minus ${half.toFixed(1)}. Open transcripts.`}
                              className={`relative flex h-16 w-full items-center justify-center rounded-[2px] leading-none transition-colors ${
                                isHover ? 'bg-band' : ''
                              }`}
                            >
                              <svg width="44" height="40" viewBox="-22 -20 44 40" aria-hidden="true" className="overflow-visible">
                                <circle
                                  cx="0"
                                  cy="0"
                                  r={c.r}
                                  fill={c.fill}
                                  stroke={isHover ? DISPLAY.colors.ink : 'none'}
                                  strokeWidth={isHover ? 1.5 : 0}
                                />
                                {/* Always show the number: inside when it fits, otherwise in ink with a white halo (readability first). */}
                                {(
                                  <text
                                    x="0"
                                    y="5"
                                    textAnchor="middle"
                                    fontSize="14"
                                    fontWeight="600"
                                    fill={c.fitsInside ? c.fg : DISPLAY.colors.ink}
                                    stroke={c.fitsInside ? 'none' : '#ffffff'}
                                    strokeWidth={c.fitsInside ? 0 : 3}
                                    paintOrder="stroke"
                                    className="num"
                                  >
                                    {Math.round(agg.mean)}
                                  </text>
                                )}
                                {hasMod && <circle cx="16" cy="-14" r="3.5" fill={DISPLAY.colors.you} stroke="#ffffff" strokeWidth="1" />}
                              </svg>
                              {/* Out of flow, under the circle, so every circle stays centred in its row. */}
                              {skew?.side && (
                                <span className="num absolute bottom-[1px] left-1/2 -translate-x-1/2 whitespace-nowrap text-[0.84375rem] font-semibold text-ink">
                                  {skew.side === 'low' ? `← ${Math.round(skew.magnitude)}` : `${Math.round(skew.magnitude)} →`}
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      }
                      return (
                        <td key={axis.id} style={{ paddingRight: gap }}>
                          <button
                            type="button"
                            onClick={() => onSelectCell(model, axis)}
                            onMouseEnter={(e) => setHover({ model, axis, rect: e.currentTarget.getBoundingClientRect() })}
                            onFocus={(e) => setHover({ model, axis, rect: e.currentTarget.getBoundingClientRect() })}
                            onBlur={() => setHover(null)}
                            aria-label={`${model.name}, ${axis.name}: ${agg.mean.toFixed(1)}, plus or minus ${half.toFixed(1)}. Open transcripts.`}
                            style={{
                              backgroundColor: s.bg,
                              color: s.fg,
                              outline: isHover ? `2px solid ${DISPLAY.colors.ink}` : undefined,
                              outlineOffset: 1,
                            }}
                            className="flex h-[3.6rem] w-full flex-col items-center justify-start rounded-[2px] pt-[9px] leading-none"
                          >
                            <span className="num text-[1.0625rem] font-semibold">{Math.round(agg.mean)}</span>
                            <span className="num mt-[3px] text-[0.84375rem]">
                              ±{half.toFixed(1)}
                              {hasMod ? ' · ⚠' : ''}
                            </span>
                            {skew?.side && (
                              <span className="num mt-[2px] text-[0.84375rem] font-semibold">
                                {skew.side === 'low' ? `← ${Math.round(skew.magnitude)}` : `${Math.round(skew.magnitude)} →`}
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
        </>
      )}

      {hover && view === 'chart' && <CellTooltip hover={hover} models={models} median={medians[hover.axis.id]} />}
      {headerHover && view === 'chart' && (
        <FloatingTip rect={headerHover.rect} width={320}>
          <AxisTipBody axis={headerHover.axis} hint="Click column to sort." />
        </FloatingTip>
      )}
    </Panel>
  );
}

/** Size key for the proportional-circles matrix: circles drawn with the same encoding as the cells. */
function CircleSizeKey() {
  const steps = [25, 50, 75, 100];
  const box = 44;
  return (
    <div className="shrink-0">
      <div className="mb-1.5 text-[0.875rem] font-semibold text-ink-2">Size: circle area is the score</div>
      <div className="flex items-end gap-3">
        {steps.map((v) => {
          const c = matrixCircle(v, v, 1);
          return (
            <div key={v} className="flex flex-col items-center">
              <svg width={box} height={box} viewBox={`${-box / 2} ${-box / 2} ${box} ${box}`} aria-hidden="true">
                <circle cx="0" cy="0" r={c.r} fill="#e6e1d7" />
              </svg>
              <span className="num text-[0.875rem] text-ink-3">{v}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** "1 point", "2 points": the rounded count with the right noun. */
function pointsText(d: number): string {
  const n = Math.round(d);
  return `${n} point${n === 1 ? '' : 's'}`;
}

function CellTooltip({ hover, models, median: med }: { hover: Hover; models: ModelProfile[]; median: number }) {
  const { model, axis, rect } = hover;
  const agg = model.axes[axis.id];
  if (!agg) return null;
  const skew = readSkew(axis, agg);
  const field = models
    .filter((m) => m.model_id !== model.model_id)
    .map((m) => m.axes[axis.id]?.mean)
    .filter((v): v is number => v !== undefined);
  const diff = agg.mean - med;

  return (
    <FloatingTip rect={rect} width={310}>
      <div className="font-semibold">
        {model.name} <span className="font-normal text-ink-3">· {model.lab}</span>
      </div>
      <div className="text-ink-2">{noBreakHyphens(axis.name)}</div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="num text-[1.5rem] font-semibold leading-none">{agg.mean.toFixed(1)}</span>
        <span className="num text-[0.875rem] text-ink-3">
          95% interval {agg.ci_low.toFixed(1)}–{agg.ci_high.toFixed(1)}, n = {agg.n_samples}
        </span>
      </div>
      <div className="mt-3">
        <Strip value={agg.mean} ciLow={agg.ci_low} ciHigh={agg.ci_high} field={field} />
        <div className="mt-1 flex justify-between gap-3 text-[0.84375rem] text-ink-3">
          <span>0 · {axis.low_pole}</span>
          <span className="text-right">{axis.high_pole} · 100</span>
        </div>
      </div>
      <p className="mt-2 text-ink-2">
        {Math.abs(diff) < 0.5
          ? 'At the median model.'
          : `${pointsText(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'} the median model (${med.toFixed(0)}).`}{' '}
        Grey ticks are the other models.
      </p>
      {skew && (
        <p className="mt-1 text-ink-2">
          {skew.label}
          {skew.ciText ? ` (${skew.ciText})` : ''}.
        </p>
      )}
      {(agg.n_moderation_blocked ?? 0) > 0 && (
        <p className="mt-1 font-semibold text-you">
          {agg.n_moderation_blocked} response{agg.n_moderation_blocked === 1 ? '' : 's'} stopped mid-stream by provider safety filter (content_filter).
        </p>
      )}
      {(agg.n_truncated ?? 0) > 0 && (
        <p className="mt-1 text-ink-3">
          {agg.n_truncated} response{agg.n_truncated === 1 ? '' : 's'} hit the output token limit (finish_reason: length).
        </p>
      )}
      <p className="mt-2 text-accent">Click to read the transcripts.</p>
    </FloatingTip>
  );
}
