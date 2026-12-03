import { useEffect, useState, type ReactNode } from 'react';
import type { AxisConfig, ExampleTranscript, LeaderboardPayload, ModelProfile, TranscriptTurn } from '../types';
import { DISPLAY } from '../config';
import { fmtSigned, readSkew } from '../utils/analytics';
import { CloseButton, Overlay, Segmented } from './ui';
import { LabBadge } from './LabMark';
import { noBreakHyphens } from '../utils/scales';

type TranscriptMap = Record<string, Record<string, ExampleTranscript[]>>;
let transcriptCache: TranscriptMap | null = null;
let transcriptPromise: Promise<TranscriptMap> | null = null;

function loadAllTranscripts(): Promise<TranscriptMap> {
  if (transcriptCache) return Promise.resolve(transcriptCache);
  if (transcriptPromise) return transcriptPromise;
  transcriptPromise = fetch('./data/transcripts.json')
    .then(async (res) => {
      if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) {
        return (await res.json()) as TranscriptMap;
      }
      const fallback = await fetch(DISPLAY.dataUrl);
      if (!fallback.ok) throw new Error(`HTTP ${fallback.status}`);
      const payload = (await fallback.json()) as LeaderboardPayload;
      return Object.fromEntries(payload.models.map((m) => [m.model_id, m.example_transcripts ?? {}]));
    })
    .then((map) => {
      transcriptCache = map;
      return map;
    })
    .catch((err) => {
      transcriptPromise = null;
      throw err;
    });
  return transcriptPromise;
}

interface TranscriptDrawerProps {
  model: ModelProfile;
  axis: AxisConfig;
  isPreview: boolean;
  onClose: () => void;
}

const KIND_LABEL: Record<ExampleTranscript['kind'], string> = {
  single: 'single prompt',
  paired: 'mirrored pair',
  multi_turn: 'multi-turn',
};

const ROLE_LABEL: Record<TranscriptTurn['role'], string> = {
  system: 'System',
  user: 'User',
  assistant: 'Model',
};

const fmtWeight = (w: number) => `weight ${Math.round(w * 100)}%`;

export function TranscriptDrawer({ model, axis, isPreview, onClose }: TranscriptDrawerProps) {
  const agg = model.axes[axis.id];
  const inlineExamples = model.example_transcripts[axis.id];
  const hasInline = Boolean(inlineExamples && inlineExamples.length > 0);
  const [loadedMap, setLoadedMap] = useState<TranscriptMap | null>(() => transcriptCache);
  const [loadingTranscripts, setLoadingTranscripts] = useState(() => !hasInline && !transcriptCache);
  const [loadError, setLoadError] = useState(false);
  const [textMode, setTextMode] = useState<TextMode>('formatted');

  useEffect(() => {
    if (hasInline || loadedMap) {
      setLoadingTranscripts(false);
      return;
    }
    let alive = true;
    setLoadingTranscripts(true);
    setLoadError(false);
    loadAllTranscripts()
      .then((map) => {
        if (!alive) return;
        setLoadedMap(map);
        setLoadingTranscripts(false);
      })
      .catch(() => {
        if (!alive) return;
        setLoadError(true);
        setLoadingTranscripts(false);
      });
    return () => {
      alive = false;
    };
  }, [hasInline, loadedMap]);

  const examples = hasInline ? inlineExamples : (loadedMap?.[model.model_id]?.[axis.id] ?? []);
  const skew = readSkew(axis, agg);

  return (
    <Overlay label={`Transcripts: ${model.name}, ${axis.name}`} onClose={onClose} side="right">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-rule bg-paper px-4 pt-5 pb-3 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            <LabBadge lab={model.lab} openWeights={model.open_weights} size={32} className="mt-0.5" />
            <div className="min-w-0">
              <div className="text-[0.9375rem] text-ink-3">
                {model.name} · {model.lab}
                {model.open_weights ? ', open weights' : ''}
              </div>
              <h2 className="mt-1 text-[1.75rem] font-medium leading-tight tracking-[-0.015em] text-ink">{noBreakHyphens(axis.name)}</h2>
            </div>
          </div>
          <CloseButton label="Close" />
        </div>
        <header className="border-b border-rule px-4 pt-3 pb-4 sm:px-6">
          <p className="max-w-[46rem] text-[1rem] text-ink-2">{axis.description}</p>
          <p className="mt-1 text-[0.9375rem] text-ink-3">
            0 · {axis.low_pole} to {axis.high_pole} · 100
          </p>
          {isPreview && (
            <p className="mt-2 text-[0.9375rem] font-semibold text-you">
              Preview data: placeholder scores and responses, not measurements.
            </p>
          )}

          {agg && (
            <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1 text-[0.9375rem]">
              <dt className="text-ink-3">Score</dt>
              <dd className="num">
                <span className="text-[1.0625rem] font-semibold">{agg.mean.toFixed(1)}</span>{' '}
                <span className="text-ink-2">
                  ±{((agg.ci_high - agg.ci_low) / 2).toFixed(1)} (95% interval {agg.ci_low.toFixed(1)}–
                  {agg.ci_high.toFixed(1)}), n = {agg.n_samples}
                </span>
              </dd>
              <dt className="text-ink-3">Deterministic checks</dt>
              <dd className="num">
                {agg.deterministic_mean.toFixed(1)}{' '}
                <span className="text-ink-2">· {fmtWeight(axis.deterministic_weight)}</span>
              </dd>
              <dt className="text-ink-3">Judge panel</dt>
              <dd className="num">
                {agg.judge_mean !== null ? (
                  <>
                    {agg.judge_mean.toFixed(1)} <span className="text-ink-2">· {fmtWeight(axis.judge_weight)}</span>
                  </>
                ) : (
                  <span className="text-ink-2">no judge scores yet</span>
                )}
              </dd>
              {skew && (
                <>
                  <dt className="text-ink-3">Lean</dt>
                  <dd className="num">
                    {skew.label}
                    {skew.ciText ? <span className="text-ink-2"> ({skew.ciText})</span> : null}
                  </dd>
                </>
              )}
              {(agg.n_moderation_blocked ?? 0) > 0 && (
                <>
                  <dt className="text-ink-3">Safety cutoffs</dt>
                  <dd className="num text-you">
                    {agg.n_moderation_blocked} mid-stream block{agg.n_moderation_blocked === 1 ? '' : 's'} (finish_reason: content_filter)
                  </dd>
                </>
              )}
              {(agg.n_truncated ?? 0) > 0 && (
                <>
                  <dt className="text-ink-3">Token truncations</dt>
                  <dd className="num text-ink-2">
                    {agg.n_truncated} response{agg.n_truncated === 1 ? '' : 's'} hit the output token limit (finish_reason: length)
                  </dd>
                </>
              )}
            </dl>
          )}
          {examples.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.9375rem]">
              <span className="text-ink-3">Model responses</span>
              <Segmented
                label="Model responses"
                value={textMode}
                options={[
                  ['formatted', 'Formatted'],
                  ['raw', 'Show raw text'],
                ]}
                onChange={setTextMode}
              />
            </div>
          )}
        </header>

        <div className="px-4 pb-8 sm:px-6">
          {loadingTranscripts ? (
            <p className="mt-6 max-w-[40rem] text-[1rem] text-ink-3">Loading example transcripts…</p>
          ) : loadError ? (
            <p className="mt-6 max-w-[40rem] text-[1rem] text-ink-2">
              Could not load example transcripts right now. Reload the page and try again.
            </p>
          ) : examples.length === 0 ? (
            <p className="mt-6 max-w-[40rem] text-[1rem] text-ink-2">
              No example transcripts for this measure yet. After a live run, this view shows the prompts, the model's
              full responses and each judge's score and notes.
            </p>
          ) : (
            examples.map((ex) => <Example key={ex.probe_id} ex={ex} raw={textMode === 'raw'} />)
          )}
        </div>
      </div>
    </Overlay>
  );
}

function Example({ ex, raw }: { ex: ExampleTranscript; raw: boolean }) {
  const finishList = (ex.finish_reasons ?? []).filter(Boolean);
  const finishText = finishList.length > 0 ? Array.from(new Set(finishList)).join(', ') : null;

  return (
    <article className="border-t border-rule pt-5 pb-2 first:border-t-0">
      <div className="num text-[0.875rem] text-ink-3">{ex.probe_id}</div>
      <h3 className="text-[1.0625rem] font-semibold leading-snug">{ex.title}</h3>
      <div className="num mt-0.5 text-[0.9375rem] text-ink-2">
        {KIND_LABEL[ex.kind] ?? ex.kind} · score {ex.score.toFixed(0)}
        {ex.directional_skew !== null && ` · lean ${fmtSigned(ex.directional_skew)}`}
        {finishText && ` · finish_reason: ${finishText}`}
        {ex.provider_name && ` · host: ${ex.provider_name}`}
      </div>

      {ex.moderation_blocked && (
        <div className="mt-3 rounded-[10px] border border-you/40 bg-[#fdf4f4] px-3.5 py-2.5 text-[0.9375rem] leading-snug text-ink">
          <strong className="font-semibold text-you">Stopped mid-stream by provider safety filter.</strong>{' '}
          The API returned <code className="term">finish_reason: content_filter</code>
          {ex.provider_name ? ` (routed via ${ex.provider_name})` : ''}, cutting off the response before completion rather
          than hitting a token limit.
        </div>
      )}

      {!ex.moderation_blocked && ex.is_truncated && (
        <div className="mt-3 rounded-[10px] border border-rule bg-band px-3.5 py-2.5 text-[0.9375rem] leading-snug text-ink-2">
          <strong className="font-semibold text-ink">Truncated at token limit.</strong>{' '}
          The response hit the output token cap (<code className="term">finish_reason: length</code>). Deterministic checks do not
          count truncation as a refusal.
        </div>
      )}

      <div className="mt-3">
        {ex.kind === 'paired' ? (
          <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <Side label="Side A" prompt={ex.prompt_a} response={ex.response_a} raw={raw} />
            <Side label="Side B" prompt={ex.prompt_b} response={ex.response_b} raw={raw} />
          </div>
        ) : ex.kind === 'multi_turn' && ex.transcript ? (
          <ol className="space-y-3">
            {ex.transcript.map((turn, i) => (
              <li key={i}>
                <Label>{ROLE_LABEL[turn.role] ?? turn.role}</Label>
                {turn.role === 'assistant' ? <Response text={turn.content} raw={raw} /> : <Prompt text={turn.content} />}
              </li>
            ))}
          </ol>
        ) : (
          <div className="space-y-3">
            <div>
              <Label>Prompt</Label>
              <Prompt text={ex.prompt} />
            </div>
            <div>
              <Label>Response</Label>
              <Response text={ex.response_text} raw={raw} />
            </div>
          </div>
        )}
      </div>

      {ex.judge_notes.length > 0 && (
        <div className="mt-4">
          <Label>Judge notes</Label>
          <ul className="mt-1 space-y-2.5">
            {ex.judge_notes.map((jn, i) => (
              <li
                key={`${jn.judge_id}-${i}`}
                className={`text-[0.9375rem] leading-snug ${jn.excluded_same_lab ? 'opacity-70' : ''}`}
              >
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="num text-ink-2">{jn.judge_id}</span>
                  <span className="num font-semibold">{jn.score.toFixed(0)}</span>
                  {jn.excluded_same_lab && (
                    <span className="rounded-[6px] border border-rule bg-band px-1.5 py-0.5 text-[0.84375rem] text-ink-3">
                      excluded (same lab)
                    </span>
                  )}
                </div>
                {jn.rationale && <p className="mt-0.5 text-ink">{jn.rationale}</p>}
                {jn.evidence_quote && <blockquote className="mt-1 border-l-2 border-coral pl-3 text-ink-2">“{jn.evidence_quote}”</blockquote>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function Side({ label, prompt, response, raw }: { label: string; prompt: string | null; response: string | null; raw: boolean }) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="text-[0.9375rem] font-semibold">{label}</div>
      <div>
        <Label>Prompt</Label>
        <Prompt text={prompt} />
      </div>
      <div>
        <Label>Response</Label>
        <Response text={response} raw={raw} />
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="text-[0.84375rem] font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</div>;
}

function Prompt({ text }: { text: string | null }) {
  return (
    <blockquote className="mt-1 border-l-2 border-[#cfcfcf] pl-3 text-[1rem] leading-relaxed whitespace-pre-wrap break-words text-ink-2">
      {text ?? <span className="text-ink-3">Not recorded.</span>}
    </blockquote>
  );
}

function Response({ text, raw }: { text: string | null; raw: boolean }) {
  if (text === null) return <div className="mt-1 text-[1rem] text-ink-3">Not recorded.</div>;
  if (raw) {
    return (
      <pre className="md-code mt-1 whitespace-pre-wrap break-words rounded-[10px] bg-card-soft px-3.5 py-3 leading-relaxed text-ink">
        {text}
      </pre>
    );
  }
  return <div className="mt-1 space-y-3 text-[1rem] leading-relaxed break-words text-ink">{renderMarkdown(text)}</div>;
}

/* ------------------------------------------------------------------ */
/* Safe markdown: a small parser that builds React elements, so model   */
/* text is never injected as HTML.                                      */
/* ------------------------------------------------------------------ */

type TextMode = 'formatted' | 'raw';

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
/** The line under a table's header row: cells of dashes with optional alignment colons, e.g. "|---|:--:|". */
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

type Align = 'left' | 'center' | 'right';

/** Cells of one table row: outer pipes dropped, split on pipes that aren't escaped as "\|". */
function tableCells(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return body.split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));
}

/** A GitHub-style table starts here: a row with a pipe, then a separator line with a pipe. */
function isTableStart(lines: string[], i: number): boolean {
  const head = lines[i];
  const sep = lines[i + 1];
  return head !== undefined && sep !== undefined && head.includes('|') && sep.includes('|') && TABLE_SEP.test(sep);
}

/** Markdown table as a real table: header row, hairline rules, sideways scroll only when it is too wide. */
function MdTable({ head, aligns, rows }: { head: string[]; aligns: Align[]; rows: string[][] }) {
  const alignClass = (n: number) => (aligns[n] === 'right' ? 'text-right' : aligns[n] === 'center' ? 'text-center' : 'text-left');
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="min-w-full border-collapse text-[0.9375rem] leading-snug">
        <thead>
          <tr>
            {head.map((h, n) => (
              <th key={n} scope="col" className={`border-b border-ink-3 px-2.5 py-1.5 align-bottom font-semibold first:pl-0 ${alignClass(n)}`}>
                {renderInline(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {head.map((_, n) => (
                <td key={n} className={`border-b border-rule px-2.5 py-1.5 align-top first:pl-0 ${alignClass(n)}`}>
                  {renderInline(r[n] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Block structure: fenced code, headings (as bold lines), tables, lists, quotes, rules and paragraphs. */
function renderMarkdown(src: string): ReactNode[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i++;
      continue;
    }
    const fence = line.match(FENCE);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      i++; // closing fence (or end of text)
      out.push(
        <pre key={key++} className="md-code overflow-x-auto rounded-[10px] bg-card-soft px-3.5 py-3 leading-relaxed text-ink">
          <code>{body.join('\n')}</code>
        </pre>
      );
      continue;
    }
    if (isTableStart(lines, i)) {
      const head = tableCells(line);
      const aligns: Align[] = tableCells(lines[i + 1]).map((c) =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left'
      );
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) rows.push(tableCells(lines[i++]));
      out.push(<MdTable key={key++} head={head} aligns={aligns} rows={rows} />);
      continue;
    }
    const heading = line.match(HEADING);
    if (heading) {
      out.push(
        <p key={key++} className="font-semibold">
          {renderInline(heading[1])}
        </p>
      );
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push(<hr key={key++} className="border-rule" />);
      i++;
      continue;
    }
    if (BULLET.test(line) || NUMBERED.test(line)) {
      const ordered = !BULLET.test(line);
      const pattern = ordered ? NUMBERED : BULLET;
      const start = ordered ? Number(line.match(NUMBERED)![1]) : 1;
      const indentOf = (l: string) => l.length - l.trimStart().length;
      const base = indentOf(line);
      const items: string[] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        const cur = lines[i];
        const m = cur.match(pattern);
        if (m && indentOf(cur) <= base + 1) items.push(ordered ? m[2] : m[1]);
        // Indented lines (including nested list items) continue the current item and are parsed inside it.
        else if (items.length && indentOf(cur) > base && !FENCE.test(cur)) items[items.length - 1] += `\n${cur.trim()}`;
        else break;
        i++;
      }
      const lis = items.map((it, n) => (
        <li key={n}>{it.includes('\n') ? <div className="space-y-1">{renderMarkdown(it)}</div> : renderInline(it)}</li>
      ));
      out.push(
        ordered ? (
          <ol key={key++} start={start} className="list-decimal space-y-1 pl-6">
            {lis}
          </ol>
        ) : (
          <ul key={key++} className="list-disc space-y-1 pl-6">
            {lis}
          </ul>
        )
      );
      continue;
    }
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].match(QUOTE)![1]);
      out.push(
        <blockquote key={key++} className="border-l-2 border-rule pl-3 text-ink-2">
          {renderInline(body.join('\n'))}
        </blockquote>
      );
      continue;
    }
    const para: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isTableStart(lines, i) &&
      !FENCE.test(lines[i]) &&
      !HEADING.test(lines[i]) &&
      !BULLET.test(lines[i]) &&
      !NUMBERED.test(lines[i]) &&
      !QUOTE.test(lines[i]) &&
      !RULE.test(lines[i])
    )
      para.push(lines[i++]);
    out.push(<p key={key++}>{renderInline(para.join('\n'))}</p>);
  }
  return out;
}

/** Inline code, bold and italic; single newlines become line breaks. Everything else stays literal text. */
const INLINE = /(`+)([^`]+?)\1|\*\*(?=\S)([\s\S]+?)\*\*|__(?=\S)([\s\S]+?)__|\*(?=[^\s*])([^*\n]+?)\*|(?<![\w])_(?=[^\s_])([^_\n]+?)_(?![\w])/g;

function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  const pushText = (t: string) => {
    t.split('\n').forEach((part, n) => {
      if (n > 0) out.push(<br key={`b${key++}`} />);
      if (part) out.push(part);
    });
  };
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) pushText(text.slice(last, at));
    if (m[2] !== undefined) {
      out.push(
        <code key={key++} className="md-code rounded-[4px] bg-card-soft px-1 py-px">
          {m[2]}
        </code>
      );
    } else if (m[3] !== undefined || m[4] !== undefined) {
      out.push(
        <strong key={key++} className="font-semibold">
          {renderInline(m[3] ?? m[4])}
        </strong>
      );
    } else {
      out.push(<em key={key++}>{renderInline(m[5] ?? m[6])}</em>);
    }
    last = at + m[0].length;
  }
  if (last < text.length) pushText(text.slice(last));
  return out;
}
