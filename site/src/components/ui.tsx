import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { DISPLAY } from '../config';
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
/* Figure panel (manual §4)                                             */
/* ------------------------------------------------------------------ */

export type PanelView = 'chart' | 'table';

export interface DownloadOption {
  label: string;
  run: () => Promise<void> | void;
}

export function Panel({
  id,
  figure,
  title,
  headlineText,
  share,
  definition,
  view,
  onView,
  downloads,
  controls,
  legend,
  children,
}: {
  id: string;
  /** Kicker: "Figure 1 · Personality heatmap". */
  figure?: string;
  /** Headline: a finding computed from the data (manual §4). */
  title: ReactNode;
  /** Plain-text headline for social images and post text. Required when the panel can be shared as an image. */
  headlineText?: string;
  /** Social image format; omit for panels without a chart (manual §10b). */
  share?: { format: CardFormat; caption?: string };
  definition?: ReactNode;
  view?: PanelView;
  onView?: (v: PanelView) => void;
  downloads?: DownloadOption[];
  controls?: ReactNode;
  legend?: ReactNode;
  children: ReactNode;
}) {
  const run = useContext(RunContext);
  const [menu, setMenu] = useState<'download' | 'share' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const chartRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(null), 3200);
    return () => window.clearTimeout(t);
  }, [status]);

  const url = sectionUrl(id);
  const postText = headlineText ?? (typeof title === 'string' ? title : 'Model Personality Bench');

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied');
    } catch {
      setStatus(url);
    }
  };

  const shareImage = async (mode: 'save' | 'share') => {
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
    try {
      setStatus(`Preparing ${opt.label}…`);
      await opt.run();
      setStatus(`${opt.label} downloaded`);
    } catch (err) {
      setStatus(`${opt.label} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const canShareFiles = canShareImages();
  const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(postText)}&url=${encodeURIComponent(url)}`;
  const liUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;

  return (
    <section id={id} className="scroll-mt-16 border border-rule bg-paper px-4 py-5 sm:px-6 sm:py-6">
      {figure && <div className="text-[0.875rem] font-semibold uppercase tracking-[0.08em] text-ink-3">{figure}</div>}
      <h2 className="mt-1 max-w-[52rem] font-serif text-[1.75rem] leading-tight text-ink">{title}</h2>
      {definition && <p className="mt-2 max-w-[46rem] text-[1.0625rem] text-ink-2">{definition}</p>}

      {(onView || downloads || controls) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          {(onView || downloads) && (
            <div className="tabs" role="toolbar" aria-label="Figure view">
              {onView && (
                <>
                  <button type="button" aria-pressed={view === 'chart'} onClick={() => onView('chart')}>
                    Chart
                  </button>
                  <button type="button" aria-pressed={view === 'table'} onClick={() => onView('table')}>
                    Table
                  </button>
                </>
              )}
              {downloads && downloads.length > 0 && (
                <button
                  type="button"
                  aria-pressed={menu === 'download'}
                  aria-expanded={menu === 'download'}
                  onClick={() => setMenu(menu === 'download' ? null : 'download')}
                >
                  Download
                </button>
              )}
              <button
                type="button"
                aria-pressed={menu === 'share'}
                aria-expanded={menu === 'share'}
                onClick={() => setMenu(menu === 'share' ? null : 'share')}
              >
                Share
              </button>
            </div>
          )}
          {controls}
        </div>
      )}

      {(menu || status) && (
        <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[0.9375rem]">
          {menu === 'download' &&
            downloads?.map((d) => (
              <button key={d.label} type="button" className="text-accent underline underline-offset-2" onClick={() => runDownload(d)}>
                {d.label}
              </button>
            ))}
          {menu === 'share' && (
            <>
              {share && (
                <button type="button" className="text-accent underline underline-offset-2" onClick={() => shareImage('save')}>
                  Save image for social
                </button>
              )}
              {share && canShareFiles && (
                <button type="button" className="text-accent underline underline-offset-2" onClick={() => shareImage('share')}>
                  Share image
                </button>
              )}
              <a href={xUrl} target="_blank" rel="noopener noreferrer" className="text-accent">
                Post on X
              </a>
              <a href={liUrl} target="_blank" rel="noopener noreferrer" className="text-accent">
                Post on LinkedIn
              </a>
              <button type="button" className="text-accent underline underline-offset-2" onClick={copyLink}>
                Copy link
              </button>
            </>
          )}
          {status && (
            <span role="status" className="text-ink-2">
              {status}
            </span>
          )}
        </div>
      )}

      <div ref={chartRef} className="mt-5">
        {children}
      </div>

      {legend && <div className="mt-4 text-[0.9375rem] leading-relaxed text-ink-2">{legend}</div>}

      <div className="mt-5 flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-rule pt-3 text-[0.875rem] text-ink-3">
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

/** Unified pill selector used across every figure: "Label: [a] [b] [c]". */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-[0.9375rem]">
      {label && <span className="mr-1 text-[0.875rem] text-ink-3">{label}:</span>}
      {options.map(([key, text]) => (
        <button key={key} type="button" className="pill" aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Plain sortable table, used by every Table view                       */
/* ------------------------------------------------------------------ */

export interface TableColumn<R> {
  key: string;
  label: string;
  numeric?: boolean;
  value: (row: R) => string | number;
  format?: (row: R) => ReactNode;
}

export function DataTable<R>({
  rows,
  columns,
  rowKey,
  initialSort,
  caption,
  maxHeight = 560,
}: {
  caption: string;
  rows: R[];
  columns: TableColumn<R>[];
  rowKey: (row: R) => string;
  initialSort?: { key: string; desc: boolean };
  maxHeight?: number;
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
    <div className="hscroll overflow-y-auto border border-rule" style={{ maxHeight }}>
      <table className="w-full border-collapse text-[0.9375rem]">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-band">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined}
                className={`border-b border-rule px-3 py-2 font-semibold ${c.numeric ? 'text-right' : 'text-left'}`}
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
            <tr key={rowKey(r)} className="odd:bg-paper even:bg-[#fafafa]">
              {columns.map((c) => (
                <td key={c.key} className={`border-b border-[#f0f0f0] px-3 py-1.5 ${c.numeric ? 'num text-right' : ''}`}>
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
      className="pointer-events-none fixed z-40 border border-[#cfcfcf] bg-paper px-4 py-3 text-[0.9375rem] leading-snug shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
      style={style}
    >
      {children}
    </div>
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

  return (
    <dialog
      ref={ref}
      aria-label={label}
      {...{ closedby: 'any' }}
      className={`mpb-dialog bg-paper p-0 text-ink ${side === 'right' ? 'mpb-dialog-right' : 'mpb-dialog-center'}`}
    >
      <div className="flex max-h-[inherit] flex-col">{children}</div>
    </dialog>
  );
}

/** Close control: a dialog-method form button, so the browser closes the dialog and fires "close". */
export function CloseButton({ label }: { label: string }) {
  return (
    <form method="dialog" className="contents">
      <button type="submit" aria-label={label} className="-mt-1 px-1 text-[1.75rem] leading-none text-ink-3 hover:text-ink">
        ×
      </button>
    </form>
  );
}
