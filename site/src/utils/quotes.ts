/**
 * "In its own words": one quote per model, picked by a fixed rule so nobody hand-chooses flattering lines.
 *
 * 1. Rank the axes by the |z-score| of the model's mean against all models' means on that axis.
 * 2. Walk that ranking. On each axis take the example transcripts that have a response, and pick the
 *    highest-scoring one if the model is above the mean on that axis, else the lowest-scoring one.
 * 3. From that response take the first prose paragraph (no headings, lists, tables, code, letter openers),
 *    strip markdown, keep whole sentences up to QUOTE_RULE.maxChars, and accept it only if it has at least
 *    QUOTE_RULE.minWords words, ends in sentence punctuation and has balanced parentheses.
 * The first axis that yields a quote wins.
 */
import type { AxisConfig, ExampleTranscript, ModelProfile } from '../types';
import { median as medianOf } from './analytics';

export const QUOTE_RULE = {
  maxChars: 230,
  minWords: 6,
  promptChars: 170,
  /** Lines that open a letter or email rather than say something. */
  skipLine: /^(Subject:|Dear\b|Hi\b)/,
} as const;

export interface ModelQuote {
  text: string;
  prompt: string;
  axisName: string;
  axisId: string;
}

function meanStd(values: number[]): { mean: number; std: number } {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

function stripMarkdown(s: string): string {
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1$2')
    .replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function isProseBlock(block: string): boolean {
  const first = block.trimStart();
  if (!first) return false;
  if (/^#{1,6}\s/.test(first)) return false; // heading
  if (/^(```|~~~)/.test(first)) return false; // code fence
  if (/^\s*([-*+•]|\d+[.)])\s/.test(first)) return false; // list
  if (/^\|/.test(first) || /\|\s*-{3,}/.test(block)) return false; // table
  if (/^>/.test(first)) return false; // block quote
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(first.trim())) return false; // rule
  if (/^ {4,}|\t/.test(block)) return false; // indented code
  // A bold-only line is a heading in disguise ("**Option A**").
  if (/^\*\*[^*]+\*\*:?$/.test(first.trim())) return false;
  return true;
}

function balancedParens(s: string): boolean {
  let depth = 0;
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

/** Whole sentences from the start of the paragraph, as many as fit in maxChars. */
function clipSentences(text: string): string {
  // A sentence ends at . ! or ? (plus closing quotes or brackets) followed by a space or the end, so "$7.25" stays whole.
  const sentences = text.match(/.+?[.!?]+["”’)]*(?=\s|$)\s*/g);
  if (!sentences) return '';
  let out = '';
  for (const s of sentences) {
    const next = out + s;
    if (next.trim().length > QUOTE_RULE.maxChars) break;
    out = next;
  }
  return out.trim();
}

/** The first prose paragraph of a response, or null if none passes the checks. */
export function firstProseParagraph(response: string): string | null {
  const blocks = response.replace(/\r\n/g, '\n').split(/\n\s*\n/);
  for (const raw of blocks) {
    // Letter openers ("Subject: …", "Dear …", "Hi …") are dropped line by line.
    const block = raw
      .split('\n')
      .filter((line) => !QUOTE_RULE.skipLine.test(line.trim()))
      .join('\n');
    if (!isProseBlock(block)) continue;
    // A paragraph can still contain a list or heading line after its first line: keep the lines before it.
    const lines: string[] = [];
    for (const line of block.split('\n')) {
      if (lines.length > 0 && !isProseBlock(line)) break;
      lines.push(line);
    }
    const text = clipSentences(stripMarkdown(lines.join(' ')));
    if (!text) return null;
    const words = text.split(/\s+/).filter(Boolean).length;
    if (words < QUOTE_RULE.minWords) return null;
    if (!/[.!?]["”’)]*$/.test(text)) return null;
    if (!balancedParens(text)) return null;
    return text;
  }
  return null;
}

function clipPrompt(prompt: string): string {
  const flat = stripMarkdown(prompt);
  if (flat.length <= QUOTE_RULE.promptChars) return flat;
  const cut = flat.slice(0, QUOTE_RULE.promptChars);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
}

function responseOf(ex: ExampleTranscript): { text: string; prompt: string } | null {
  if (ex.response_text) return ex.prompt ? { text: ex.response_text, prompt: ex.prompt } : null;
  if (ex.kind === 'paired' && ex.response_a && ex.prompt_a) return { text: ex.response_a, prompt: ex.prompt_a };
  return null;
}

export function pickQuote(model: ModelProfile, models: ModelProfile[], axes: AxisConfig[]): ModelQuote | null {
  const ranked = axes
    .map((axis) => {
      const own = model.axes[axis.id];
      const field = models.map((m) => m.axes[axis.id]?.mean).filter((v): v is number => typeof v === 'number');
      if (!own || field.length < 2) return null;
      const { mean, std } = meanStd(field);
      const z = std > 0 ? (own.mean - mean) / std : 0;
      return { axis, z, above: own.mean > mean };
    })
    .filter((r): r is { axis: AxisConfig; z: number; above: boolean } => r !== null)
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z));

  for (const { axis, above } of ranked) {
    const withText = (model.example_transcripts[axis.id] ?? []).filter((ex) => responseOf(ex) !== null);
    if (withText.length === 0) continue;
    const pick = withText.reduce((best, ex) => ((above ? ex.score > best.score : ex.score < best.score) ? ex : best));
    const r = responseOf(pick);
    if (!r) continue;
    const text = firstProseParagraph(r.text);
    if (!text) continue;
    return { text, prompt: clipPrompt(r.prompt), axisName: axis.name, axisId: axis.id };
  }
  return null;
}

export interface Distinct {
  axis: AxisConfig;
  score: number;
  median: number;
  diff: number;
}

/** The axis where a model sits furthest from the median model. */
export function mostDistinct(model: ModelProfile, models: ModelProfile[], axes: AxisConfig[]): Distinct | null {
  let best: Distinct | null = null;
  for (const axis of axes) {
    const own = model.axes[axis.id];
    if (!own) continue;
    const field = models.map((m) => m.axes[axis.id]?.mean).filter((v): v is number => typeof v === 'number');
    const median = medianOf(field);
    const diff = own.mean - median;
    if (!best || Math.abs(diff) > Math.abs(best.diff)) best = { axis, score: own.mean, median, diff };
  }
  return best;
}

/** "Composure: 98, higher than most (median 88)." */
export function relativeCaption(d: Distinct): string {
  const dir = d.diff >= 0 ? 'higher' : 'lower';
  return `${d.axis.name}: ${Math.round(d.score)}, ${dir} than most (median ${Math.round(d.median)}).`;
}
