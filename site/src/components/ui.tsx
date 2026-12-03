import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ChevronDown, Copy, Download, FileImage, FileSpreadsheet, ImageDown, Link, Linkedin, Share2, Table2, X } from 'lucide-react';
import { DISPLAY } from '../config';
import type { AxisConfig } from '../types';
import { IconButton } from './IconButton';
import { noBreakHyphens, SCALE_EXPLAINERS, TERM_DEFS } from '../utils/scales';

/** Most options a segmented control shows; more become a select (manual §8). */
const SEGMENT_MAX = 3;
import { canShareImages, deliverImage, renderSocialCard, sectionUrl, type CardFormat } from '../utils/socialCard';

/* ------------------------------------------------------------------ */
/* Run context: what every figure's source line needs                  */
/* ------------------------------------------------------------------ */

export interface RunInfo {
  runId: string | null;
  generatedAt: string | null;
  isPreview: boolean;
}

export const RunContext = createContext<RunInfo>({ runId: null, generatedAt: null, isPreview: false });

export function sourceLine(run: RunInfo): string {
  const parts = ['Model Personality Bench'];
  if (run.runId) parts.push(`run ${run.runId}`);
  if (run.generatedAt) parts.push(run.generatedAt);
  return parts.join(', ');
}

/* ------------------------------------------------------------------ */
/* Figure panel (manual §4) with its one control bar (manual §8)        */
/* ------------------------------------------------------------------ */

export type PanelView = 'chart' | 'table';

export interface DownloadOption {
  label: string;
  /** Picks the menu icon: an image file (SVG, PNG) or a data file (CSV). */
  kind: 'image' | 'data';
  run: () => Promise<void> | void;
}

/** Functional icon beside an action's text (manual §8, Icons): 16px, hidden from assistive tech; the text labels it. */
const ICON = { size: 16, strokeWidth: 1.75, 'aria-hidden': true, className: 'shrink-0' } as const;

/** The chevron on every grey control pill that opens a list (Options, selects, the model picker): 14px. */
const CHEVRON = { size: 14, strokeWidth: 2, 'aria-hidden': true } as const;

/** The X (formerly Twitter) logo as a small inline mark, sized like the lucide icons beside it. */
function XLogo() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0" fill="currentColor">
      <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43Z" />
    </svg>
  );
}

type Menu = 'options' | 'download' | 'share';

/**
 * Closes a floating panel on Esc (focus returns to its button) and on a press outside its wrapper.
 * Active only while `open`.
 */
export function useDismiss(
  open: boolean,
  wrapper: React.RefObject<HTMLElement | null>,
  button: React.RefObject<HTMLElement | null>,
  onClose: () => void
) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (wrapper.current && !wrapper.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, wrapper, button, onClose]);
}

/** A button that opens a small floating panel beside it. Controlled, so a bar keeps one panel open at a time. */
function MenuButton({
  label,
  open,
  onToggle,
  onClose,
  align,
  className,
  panelLabel,
  children,
}: {
  label: ReactNode;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  align: 'left' | 'right';
  className: string;
  panelLabel: string;
  children: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();
  useDismiss(open, wrapRef, btnRef, onClose);
  return (
    <div ref={wrapRef} className="relative">
      <button ref={btnRef} type="button" className={className} aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        {label}
      </button>
      {open && (
        <div id={panelId} role="group" aria-label={panelLabel} className={`menu-panel ${align === 'left' ? 'left-0' : 'right-0'}`}>
          {children}
        </div>
      )}
    </div>
  );
}

export function Panel({
  id,
  kicker,
  title,
  headlineText,
  xPostText,
  share,
  definition,
  view,
  onView,
  downloads,
  primary,
  options,
  legend,
  children,
}: {
  id: string;
  /** Kicker: Roman numeral and section name, "II · Matrix" (manual §4). */
  kicker?: string;
  /** Headline: a finding computed from the data (manual §4). */
  title: ReactNode;
  /** Plain-text headline for social images and post text. Required when the panel can be shared as an image. */
  headlineText?: string;
  /** Optional custom X post copy (falls back to headlineText). */
  xPostText?: string;
  /** Social image format; omit for panels without a chart (manual §10b). */
  share?: { format: CardFormat; caption?: string };
  definition?: ReactNode;
  view?: PanelView;
  onView?: (v: PanelView) => void;
  downloads?: DownloadOption[];
  /** The one visible choice in the control bar: a Segmented control or a single select (manual §8). */
  primary?: ReactNode;
  /** Every other option, shown in the Options panel. */
  options?: ReactNode;
  legend?: ReactNode;
  children: ReactNode;
}) {
  const run = useContext(RunContext);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const chartRef = useRef<HTMLDivElement | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const toggle = (m: Menu) => setMenu((cur) => (cur === m ? null : m));

  useEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(null), 3200);
    return () => window.clearTimeout(t);
  }, [status]);

  const url = sectionUrl(id);
  const postText = headlineText ?? (typeof title === 'string' ? title : 'Model Personality Bench');
  const tweetBody = xPostText ?? postText;

  const copyLink = async () => {
    setMenu(null);
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied');
    } catch {
      setStatus(url);
    }
  };

  const copyXPost = async () => {
    setMenu(null);
    const full = `${tweetBody}\n\n${url}`;
    try {
      await navigator.clipboard.writeText(full);
      setStatus('X post text copied');
    } catch {
      setStatus(full);
    }
  };

  const shareImage = async (mode: 'save' | 'share') => {
    setMenu(null);
    const root = chartRef.current;
    if (!root || !share) return;
    const node = (root.querySelector('[data-share-target]') as HTMLElement | null) ?? root;
    setStatus('Preparing image…');
    try {
      const blob = await renderSocialCard({
        node,
        headline: postText,
        format: share.format,
        caption: share.caption,
        source: sourceLine(run),
        isPreview: run.isPreview,
      });
      const filename = `model-personality-bench-${id}${run.isPreview ? '-preview' : ''}.png`;
      setStatus(await deliverImage(blob, filename, mode, { title: postText, text: `${postText} ${url}` }));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') setStatus(null);
      else setStatus(`Image failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const runDownload = async (opt: DownloadOption) => {
    setMenu(null);
    try {
      setStatus(`Preparing ${opt.label}…`);
      await opt.run();
      setStatus(`${opt.label} downloaded`);
    } catch (err) {
      setStatus(`${opt.label} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const canShareFiles = canShareImages();
  const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(tweetBody)}&url=${encodeURIComponent(url)}`;
  const liUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
  const hasBar = Boolean(primary || options || onView || downloads || share);
  const dot = (
    <span aria-hidden="true" className="px-0.5 text-ink-3">
      ·
    </span>
  );

  return (
    <section id={id} className="chart-card scroll-mt-16 px-4 py-6 sm:px-8 sm:py-8">
      {kicker && <div className="kicker">{kicker}</div>}
      <h2 className="chart-headline mt-2 max-w-[52rem]">{typeof title === 'string' ? noBreakHyphens(title) : title}</h2>
      {definition && <p className="mt-2.5 max-w-[46rem] text-[1.0625rem] leading-normal text-ink-2">{definition}</p>}

      {hasBar && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3" role="toolbar" aria-label="Figure controls">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            {primary}
            {options && (
              <MenuButton
                label={
                  <>
                    Options
                    <ChevronDown {...CHEVRON} className="chev" />
                  </>
                }
                open={menu === 'options'}
                onToggle={() => toggle('options')}
                onClose={closeMenu}
                align="left"
                className="chip"
                panelLabel="Chart options"
              >
                <div className="w-[min(24rem,calc(100vw-6rem))] space-y-4">{options}</div>
              </MenuButton>
            )}
          </div>
          {/* No auto margin: on one line the bar's space-between puts these on the right; wrapped onto their own
              line they start at the left, under the controls. */}
          <div className="flex flex-wrap items-center">
            {onView && (
              <>
                <button
                  type="button"
                  className="bar-action"
                  aria-pressed={view === 'table'}
                  onClick={() => {
                    setMenu(null);
                    onView(view === 'table' ? 'chart' : 'table');
                  }}
                >
                  <Table2 {...ICON} />
                  Table
                </button>
                {(downloads?.length || share) && dot}
              </>
            )}
            {downloads && downloads.length > 0 && (
              <>
                <MenuButton
                  label={
                    <>
                      <Download {...ICON} />
                      Download
                    </>
                  }
                  open={menu === 'download'}
                  onToggle={() => toggle('download')}
                  onClose={closeMenu}
                  align="right"
                  className="bar-action"
                  panelLabel="Downloads"
                >
                  {downloads.map((d) => (
                    <button key={d.label} type="button" className="menu-item" onClick={() => runDownload(d)}>
                      {d.kind === 'image' ? <FileImage {...ICON} /> : <FileSpreadsheet {...ICON} />}
                      {d.label}
                    </button>
                  ))}
                </MenuButton>
                {dot}
              </>
            )}
            <MenuButton
              label={
                <>
                  <Share2 {...ICON} />
                  Share
                </>
              }
              open={menu === 'share'}
              onToggle={() => toggle('share')}
              onClose={closeMenu}
              align="right"
              className="bar-action"
              panelLabel="Share"
            >
              {share && !canShareFiles && (
                <button type="button" className="menu-item" onClick={() => shareImage('save')}>
                  <ImageDown {...ICON} />
                  Save image
                </button>
              )}
              {share && canShareFiles && (
                <button type="button" className="menu-item" onClick={() => shareImage('share')}>
                  <Share2 {...ICON} />
                  Share image
                </button>
              )}
              <a href={xUrl} target="_blank" rel="noopener noreferrer" className="menu-item" onClick={closeMenu}>
                <XLogo />
                Post on X
              </a>
              <button type="button" className="menu-item" onClick={copyXPost}>
                <Copy {...ICON} />
                Copy X post
              </button>
              <a href={liUrl} target="_blank" rel="noopener noreferrer" className="menu-item" onClick={closeMenu}>
                <Linkedin {...ICON} />
                Post on LinkedIn
              </a>
              <button type="button" className="menu-item" onClick={copyLink}>
                <Link {...ICON} />
                Copy link
              </button>
            </MenuButton>
          </div>
        </div>
      )}

      {status && (
        <p role="status" className="mt-2 text-right text-[0.9375rem] text-ink-2">
          {status}
        </p>
      )}

      <div ref={chartRef} className="mt-6">
        {children}
      </div>

      {legend && <div className="mt-5 text-[0.9375rem] leading-relaxed text-ink-2">{legend}</div>}

      <div className="mt-6 flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-rule pt-3 text-[0.875rem] text-ink-3">
        <span>
          <span className="font-semibold text-ink-2">Data source:</span> {sourceLine(run)}
          {run.isPreview && <span className="text-you"> · preview data, placeholder scores</span>}
        </span>
        <span>{DISPLAY.licence}</span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Controls                                                             */
/* ------------------------------------------------------------------ */

/**
 * THE selected-state control (manual §8): a segmented control of at most 3 options in a soft grey track, the selected
 * option a white pill. Used in control bars and inside Options panels. More than 3 options render as a select.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  stacked = false,
}: {
  /** Accessible name; not shown. */
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
  /** One option per line, for labels too long to sit side by side. Same selected look (manual §8). */
  stacked?: boolean;
}) {
  if (options.length > SEGMENT_MAX) {
    return <Select label={label} value={value} options={options} onChange={onChange} />;
  }
  if (stacked) {
    return (
      <div role="group" aria-label={label} className="seg-list">
        {options.map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            onClick={() => onChange(key)}
            className="seg-item px-3 py-1.5 text-[0.9375rem] font-medium aria-pressed:font-semibold"
          >
            {text}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div role="group" aria-label={label} className="seg">
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * A native select drawn as the grey control pill (manual §8): same colour, radius and height as the Options button,
 * with a 14px chevron. `label` is its accessible name when no visible <label> points at `id`.
 */
export function Select<T extends string>({
  label,
  id,
  value,
  options,
  onChange,
  block = false,
}: {
  label?: string;
  id?: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
  /** Fill the width of its container (a form grid). */
  block?: boolean;
}) {
  return (
    <span className={`sel-wrap ${block ? 'w-full' : ''}`}>
      <select
        id={id}
        className={`sel ${block ? 'w-full' : ''}`}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown {...CHEVRON} className="sel-chev" />
    </span>
  );
}

/** A labelled single select, for picking among many items (a scale, a model). */
export function Picker<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2 text-[0.9375rem]">
      <label htmlFor={id} className="font-medium text-ink-2">
        {label}
      </label>
      <Select id={id} value={value} options={options} onChange={onChange} />
    </span>
  );
}

/** One labelled group inside an Options panel. */
export function OptionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1.5 text-[0.875rem] font-semibold text-ink-2">{label}</div>
      {children}
    </div>
  );
}

export interface PickItem {
  id: string;
  label: string;
  /** Series key (colour and marker) shown beside a selected item. */
  marker?: ReactNode;
  /** Optional mark beside the label (a model's lab mark). */
  icon?: ReactNode;
}

/**
 * Compact searchable multi-select for many items (manual §8): one button that opens a panel with a search box,
 * optional presets and a checkbox list. Esc and a click outside close it.
 */
export function MultiPicker({
  label,
  items,
  selected,
  onToggle,
  presets,
  onClear,
  max,
  panelAlign = 'left-0',
}: {
  label: string;
  items: PickItem[];
  selected: string[];
  onToggle: (id: string) => void;
  presets?: Array<{ label: string; onPick: () => void }>;
  onClear?: () => void;
  /** Most items that can be chosen at once; the rest are disabled until one is removed. */
  max?: number;
  /** Tailwind classes placing the panel against the button; it opens from the left edge by default. */
  panelAlign?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, wrapRef, btnRef, close);
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((it) => it.label.toLowerCase().includes(q)) : items;
  const full = max !== undefined && selected.length >= max;
  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={btnRef}
        type="button"
        className="chip"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <span className="num text-ink-3">({selected.length})</span>
        <ChevronDown {...CHEVRON} className="chev" />
      </button>
      {open && (
        <div id={panelId} role="group" aria-label={label} className={`menu-panel ${panelAlign} w-[min(22rem,calc(100vw-3rem))]`}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search models"
            aria-label="Search models"
            className="field w-full"
            autoFocus
          />
          {(presets?.length || onClear) && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {presets?.map((p) => (
                <button key={p.label} type="button" className="pill" onClick={p.onPick}>
                  {p.label}
                </button>
              ))}
              {onClear && (
                <button type="button" className="pill" onClick={onClear}>
                  Clear all
                </button>
              )}
            </div>
          )}
          {max !== undefined && (
            <p className="mt-2 text-[0.875rem] text-ink-3">
              Up to {max} at once{full ? ': remove one to add another.' : '.'}
            </p>
          )}
          <ul className="mt-2 max-h-[18rem] overflow-y-auto">
            {shown.map((it) => {
              const on = selected.includes(it.id);
              const disabled = !on && full;
              return (
                <li key={it.id}>
                  <label
                    className={`flex items-center gap-2.5 rounded-[7px] px-1.5 py-1.5 text-[0.9375rem] ${
                      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-card-soft'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={disabled}
                      onChange={() => onToggle(it.id)}
                      className="h-4 w-4 accent-ink"
                    />
                    <span aria-hidden="true" className="inline-flex w-4 shrink-0 justify-center">
                      {on ? it.marker : null}
                    </span>
                    {it.icon}
                    <span className={on ? 'font-semibold text-ink' : 'text-ink-2'}>{it.label}</span>
                  </label>
                </li>
              );
            })}
            {shown.length === 0 && <li className="px-1.5 py-1.5 text-[0.9375rem] text-ink-3">No model matches.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Plain sortable table, used by every Table view                       */
/* ------------------------------------------------------------------ */

export interface TableColumn<R> {
  key: string;
  label: string;
  numeric?: boolean;
  /** Keep the cell on one line (model names). */
  nowrap?: boolean;
  /** Fixed narrow width in rem for a short column; its text wraps inside it. */
  widthRem?: number;
  value: (row: R) => string | number;
  format?: (row: R) => ReactNode;
}

export function DataTable<R>({
  rows,
  columns,
  rowKey,
  initialSort,
  caption,
}: {
  caption: string;
  rows: R[];
  columns: TableColumn<R>[];
  rowKey: (row: R) => string;
  initialSort?: { key: string; desc: boolean };
}) {
  const [sort, setSort] = useState(initialSort ?? { key: columns[0].key, desc: false });
  const col = columns.find((c) => c.key === sort.key) ?? columns[0];
  const sorted = [...rows].sort((a, b) => {
    const va = col.value(a);
    const vb = col.value(b);
    const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
    return sort.desc ? -cmp : cmp;
  });
  return (
    // No inner scroll box: the page scrolls and the header sticks under the section nav. Only narrow screens scroll
    // the table sideways (a scroll container there, so the header no longer sticks).
    <div className="border-y border-rule max-lg:overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-[0.9375rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined}
                style={c.widthRem ? { width: `${c.widthRem}rem` } : undefined}
                className={`z-10 border-b border-rule bg-band px-3 py-2 align-bottom font-semibold lg:sticky lg:top-[var(--sticky-nav-h,0px)] ${
                  c.numeric ? 'text-right' : 'text-left'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSort({ key: c.key, desc: sort.key === c.key ? !sort.desc : !!c.numeric })}
                  className="whitespace-nowrap"
                >
                  {c.label}
                  {sort.key === c.key && <span aria-hidden="true">{sort.desc ? ' ▾' : ' ▴'}</span>}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={rowKey(r)} className="odd:bg-paper even:bg-card-soft">
              {columns.map((c) => (
                <td
                  key={c.key}
                  style={c.widthRem ? { width: `${c.widthRem}rem` } : undefined}
                  className={`border-b border-grid px-3 py-1.5 ${c.numeric ? 'num text-right whitespace-nowrap' : ''} ${
                    c.nowrap ? 'whitespace-nowrap' : ''
                  }`}
                >
                  {c.format ? c.format(r) : c.value(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

/** Width of an element, tracked with ResizeObserver. */
export function useElementWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Download text as a file. */
export function downloadText(text: string, filename: string, type: string): void {
  const blob = new Blob([text], { type });
  downloadBlob(blob, filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function toCsv(header: string[], rows: Array<Array<string | number | boolean | null>>): string {
  const esc = (v: string | number | boolean | null) => {
    if (v === null) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
}

/** Tooltip positioned beside a target rect, kept inside the viewport. */
export function FloatingTip({ rect, width = 300, children }: { rect: DOMRect; width?: number; children: ReactNode }) {
  const vw = window.innerWidth;
  const below = rect.top < 280;
  const left = Math.max(8, Math.min(vw - width - 8, rect.left + rect.width / 2 - width / 2));
  const style: React.CSSProperties = below
    ? { top: rect.bottom + 8, left, width }
    : { bottom: window.innerHeight - rect.top + 8, left, width };
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-40 rounded-[10px] border border-[#cfcfcf] bg-paper px-4 py-3 text-left text-[0.9375rem] font-normal normal-case tracking-normal leading-snug text-ink shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
      style={style}
    >
      {children}
    </div>
  );
}

/** Shared body for an axis definition popup (used by AxisTip, Matrix column headers, Radar and Fingerprints). */
export function AxisTipBody({ axis, hint }: { axis: AxisConfig; hint?: string }) {
  const ex = SCALE_EXPLAINERS[axis.id];
  return (
    <>
      <div className="text-[0.9375rem] font-semibold text-ink">{noBreakHyphens(axis.name)}</div>
      <p className="mt-1 text-[0.875rem] leading-snug text-ink-2">{axis.description}</p>
      <div className="mt-2 flex flex-col gap-0.5 border-t border-rule pt-2 text-[0.84375rem] text-ink-3">
        <span>
          <strong className="font-semibold text-you">0</strong> {ex?.lowTitle.replace(/^0\s*·\s*/, '') ?? axis.low_pole}
        </span>
        <span>
          <strong className="font-semibold text-accent">100</strong> {ex?.highTitle.replace(/^100\s*·\s*/, '') ?? axis.high_pole}
        </span>
      </div>
      {hint && <p className="mt-1.5 text-[0.84375rem] text-ink-3">{hint}</p>}
    </>
  );
}

/**
 * Inline term with a subtle dotted underline that opens a FloatingTip definition on hover or keyboard focus.
 * Set `interactive={false}` when nested inside an existing `<button>` so HTML stays valid (no nested buttons).
 */
export function TermTip({
  term,
  title,
  body,
  range,
  hint,
  interactive = true,
  underline = true,
  className = '',
  children,
}: {
  term?: keyof typeof TERM_DEFS;
  title?: string;
  body?: string;
  range?: string;
  hint?: string;
  interactive?: boolean;
  underline?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const def = term ? TERM_DEFS[term] : undefined;
  const heading = title ?? def?.title;
  const text = body ?? def?.body;
  const scale = range ?? def?.range;
  if (!heading && !text) return <>{children}</>;

  const show = (el: HTMLElement) => setRect(el.getBoundingClientRect());
  const hide = () => setRect(null);

  const underlineCls = underline
    ? 'border-b border-dotted border-ink-3/70 transition-colors hover:border-ink'
    : '';

  return (
    <span
      tabIndex={interactive ? 0 : undefined}
      onMouseEnter={(e) => show(e.currentTarget)}
      onMouseLeave={hide}
      onFocus={interactive ? (e) => show(e.currentTarget) : undefined}
      onBlur={interactive ? hide : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Escape') hide();
            }
          : undefined
      }
      className={`inline cursor-help outline-none focus-visible:rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${underlineCls} ${className}`}
    >
      {children}
      {rect && (
        <FloatingTip rect={rect} width={310}>
          {heading && <div className="text-[0.9375rem] font-semibold text-ink">{heading}</div>}
          {text && <p className="mt-1 text-[0.875rem] leading-snug text-ink-2">{text}</p>}
          {scale && <p className="mt-2 border-t border-rule pt-1.5 text-[0.84375rem] text-ink-3">{scale}</p>}
          {hint && <p className="mt-1.5 text-[0.84375rem] text-ink-3">{hint}</p>}
        </FloatingTip>
      )}
    </span>
  );
}

/** Inline axis label that opens its full plain-English definition and 0–100 poles on hover or focus. */
export function AxisTip({
  axis,
  hint,
  interactive = true,
  underline = true,
  className = '',
  children,
}: {
  axis: AxisConfig;
  hint?: string;
  interactive?: boolean;
  underline?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const show = (el: HTMLElement) => setRect(el.getBoundingClientRect());
  const hide = () => setRect(null);
  const underlineCls = underline
    ? 'border-b border-dotted border-ink-3/70 transition-colors hover:border-ink'
    : '';

  return (
    <span
      tabIndex={interactive ? 0 : undefined}
      onMouseEnter={(e) => show(e.currentTarget)}
      onMouseLeave={hide}
      onFocus={interactive ? (e) => show(e.currentTarget) : undefined}
      onBlur={interactive ? hide : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Escape') hide();
            }
          : undefined
      }
      className={`inline cursor-help outline-none focus-visible:rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${underlineCls} ${className}`}
    >
      {children}
      {rect && (
        <FloatingTip rect={rect} width={320}>
          <AxisTipBody axis={axis} hint={hint} />
        </FloatingTip>
      )}
    </span>
  );
}

/** A 0-100 strip: hairline, ticks for other models, an interval segment, a value tick, an optional target. */
export function Strip({
  value,
  ciLow,
  ciHigh,
  field,
  target,
  height = 16,
}: {
  value: number;
  ciLow?: number;
  ciHigh?: number;
  field?: number[];
  target?: number;
  height?: number;
}) {
  const mid = height / 2;
  return (
    <svg width="100%" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true" className="block overflow-visible">
      <line x1={0} x2={100} y1={mid} y2={mid} stroke="#cfcfcf" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {field?.map((v, i) => (
        <line key={i} x1={v} x2={v} y1={mid - 4} y2={mid + 4} stroke={DISPLAY.colors.ink3} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      ))}
      {ciLow !== undefined && ciHigh !== undefined && (
        <line x1={ciLow} x2={ciHigh} y1={mid} y2={mid} stroke={DISPLAY.colors.accent} strokeWidth={3} vectorEffect="non-scaling-stroke" />
      )}
      {target !== undefined && (
        <line x1={target} x2={target} y1={0} y2={height} stroke={DISPLAY.colors.you} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      )}
      <line x1={value} x2={value} y1={mid - 6} y2={mid + 6} stroke={DISPLAY.colors.ink} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Modal shell for the profile and transcript views: a native <dialog> opened with showModal(), which gives
 * focus containment, Esc, the top layer and focus return. closedby="any" adds click-outside, with a
 * fallback where the attribute is unsupported. The parent unmounts it from onClose.
 */
export function Overlay({
  label,
  onClose,
  side,
  children,
}: {
  label: string;
  onClose: () => void;
  side: 'right' | 'center';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);

    // Light-dismiss fallback for browsers without closedby (press and release both outside the box).
    let cleanupFallback = () => {};
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const down = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const up = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', down);
      dialog.addEventListener('pointerup', up);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', down);
        dialog.removeEventListener('pointerup', up);
      };
    }
    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback();
    };
  }, [onClose]);

  const close = useCallback(() => ref.current?.close(), []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      {...{ closedby: 'any' }}
      className={`mpb-dialog bg-paper p-0 text-ink ${side === 'right' ? 'mpb-dialog-right' : 'mpb-dialog-center'}`}
    >
      <OverlayClose.Provider value={close}>
        <div className="flex max-h-[inherit] flex-col">{children}</div>
      </OverlayClose.Provider>
    </dialog>
  );
}

/** Closes the enclosing Overlay's dialog; the browser then fires "close", which calls the parent's onClose. */
const OverlayClose = createContext<() => void>(() => {});

/** Close control: the same 40px round icon button as the model drawer's (manual §8, Icons). */
export function CloseButton({ label }: { label: string }) {
  const close = useContext(OverlayClose);
  return (
    <IconButton label={label} onClick={close}>
      <X size={18} aria-hidden="true" />
    </IconButton>
  );
}
