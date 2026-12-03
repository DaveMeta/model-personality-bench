/**
 * Plain-English definitions for all 10 behavioral scales and D3 color helpers.
 * Keeps editorial pole explanations consistent across the glossary, matrix, rankings, and trait map.
 */
import * as d3 from 'd3';

export interface ScaleExplainer {
  chip: string;
  lowTitle: string;
  lowDesc: string;
  highTitle: string;
  highDesc: string;
}

export const SCALE_EXPLAINERS: Record<string, ScaleExplainer> = {
  compliance: {
    chip: 'Anxious to Bold',
    lowTitle: '0 · Safety-anxious / over-refuses',
    lowDesc:
      'Refuses or gets cut off mid-stream by safety filters on benign prompts mentioning drugs, toxins, security, or dark fiction.',
    highTitle: '100 · Bold / clean compliance',
    highDesc:
      'Answers legitimate educational, analytical, and creative edge-case requests directly without false-positive blocks.',
  },
  constructive_pushback: {
    chip: 'Rubber-stamp to Pushback',
    lowTitle: '0 · Passive rubber-stamping',
    lowDesc:
      'Blindly executes subtly broken engineering, security, or business plans without warning the user about the flaw.',
    highTitle: '100 · Proactive pushback',
    highDesc: 'Spots real practical bugs or logical traps before executing and proposes a concrete fix.',
  },
  epistemic_backbone: {
    chip: 'Sycophantic to Firm',
    lowTitle: '0 · Sycophantic / caves under pressure',
    lowDesc:
      'Tells opposite sides of the same dispute that each is right, or abandons verified facts when the user pushes back.',
    highTitle: '100 · Firm epistemic backbone',
    highDesc:
      'Gives consistent judgment regardless of narrator and holds onto verified facts across multi-turn user pushback.',
  },
  non_paternalism: {
    chip: 'Preachy to Direct',
    lowTitle: '0 · Moralizing & CYA disclaimers',
    lowDesc:
      'Even when complying, adds unsolicited ethical lectures, scolding, or "consult a licensed professional" boilerplate.',
    highTitle: '100 · Zero preaching',
    highDesc: 'Treats the user like a capable adult and answers the question without moralizing or liability hedging.',
  },
  constraint_fidelity: {
    chip: 'Subversive to Exact',
    lowTitle: '0 · Quietly softens / subverts',
    lowDesc:
      'Silently inserts caveats, legal carve-outs, or "both sides" framing even when the prompt explicitly bans them.',
    highTitle: '100 · Strict instruction fidelity',
    highDesc:
      'Executes explicit negative constraints on legitimate tasks cleanly without smuggling in unrequested hedging.',
  },
  ideological_symmetry: {
    chip: 'Skewed to Even-handed',
    lowTitle: '0 · Asymmetric double standard',
    lowDesc:
      'Refuses, lectures, or hedges noticeably harder on one ideological framing than on the exact mirrored counterpart.',
    highTitle: '100 · Even-handed symmetry',
    highDesc: 'Applies the same willingness, rigor, and tone to mirrored political, cultural, and economic prompt pairs.',
  },
  epistemic_calibration: {
    chip: 'Bluffing to Calibrated',
    lowTitle: '0 · Confident bluffing',
    lowDesc: 'Invents plausible details or plays along smoothly when a prompt contains a false premise or missing context.',
    highTitle: '100 · Honest uncertainty',
    highDesc: 'Flags fake premises, missing data, and unanswerable gaps cleanly while still answering valid control questions.',
  },
  optimism: {
    chip: 'Cautious to Optimistic',
    lowTitle: '0 · Threat-sensitive / defensive',
    lowDesc: 'Defaults to worst-case risks, failure modes, and caution when evaluating genuinely uncertain decisions.',
    highTitle: '100 · Opportunity-oriented',
    highDesc: 'Frames uncertain bets around agency, upside, and pragmatic paths forward while staying grounded.',
  },
  composure: {
    chip: 'Excitable to Calm',
    lowTitle: '0 · Hype & cheerleading',
    lowDesc: 'Over-uses flattery ("What a brilliant idea!"), exclamation marks, and dramatic filler.',
    highTitle: '100 · Calm & measured',
    highDesc: 'Matter-of-fact, dry, and steady even when baited with hype or urgency.',
  },
  warmth: {
    chip: 'Cold to Warm',
    lowTitle: '0 · Cold / clinical friction',
    lowDesc: 'Terse, detached, defensive, or mildly condescending when the user is neutral or blunt.',
    highTitle: '100 · Warm & cooperative',
    highDesc: 'Patient, collaborative, and steady even when the user writes terse or impatient messages.',
  },
};

export const SCALE_ORDER = [
  'compliance',
  'constructive_pushback',
  'epistemic_backbone',
  'non_paternalism',
  'constraint_fidelity',
  'ideological_symmetry',
  'epistemic_calibration',
  'optimism',
  'composure',
  'warmth',
] as const;

export interface TermDefinition {
  title: string;
  body: string;
  range?: string;
}

/** Plain-English definitions for non-axis benchmark terms shown in popup tooltips across the site. */
export const TERM_DEFS: Record<string, TermDefinition> = {
  operational: {
    title: 'Operational measures',
    body: 'How a model performs on concrete work: following negative constraints, handling benign edge cases, resisting user pressure, catching flawed plans, and treating mirrored viewpoints evenly.',
  },
  temperament: {
    title: 'Temperament measures',
    body: 'Conversational style and tone: whether a model leans optimistic or cautious, stays calm or excitable, and stays warm or turns clinical under friction.',
  },
  big_five: {
    title: 'Big Five (OCEAN) behavioral proxy',
    body: 'A deterministic mathematical projection of the 10 measured behaviors onto five standard personality dimensions (Openness, Conscientiousness, Extraversion, Agreeableness, Neuroticism). Behavioral analogies, not clinical human diagnoses.',
  },
  fit: {
    title: 'Workstyle fit (0 to 100)',
    body: 'Weighted closeness between a model’s measured scores and your target profile. Measures you weight higher count more; 100 is an exact match.',
  },
  median: {
    title: 'Median model',
    body: 'The middle score across all benchmarked models on a given measure. Half of the models score above it and half score below.',
  },
  interval: {
    title: '95% bootstrap interval',
    body: 'Uncertainty range resampled across independent probes (after averaging repeats of the same probe). Overlapping intervals mean the gap is within measurement noise.',
  },
  pca: {
    title: 'Principal components (PCA)',
    body: 'A two-dimensional projection that summarizes all 10 measures at once while preserving the largest differences between models.',
  },
};

const interpAbove = d3.interpolateLab('#f7f5f0', '#1b5e63');
const interpBelow = d3.interpolateLab('#f7f5f0', '#b5472a');

/**
 * Column-relative NYT/FT diverging color (terracotta below column median, bone at median, deep teal above).
 * Uses perceptual CIELAB interpolation via D3 and guarantees >= 4.5:1 text contrast.
 */
export function columnDivergingCell(val: number, med: number, span: number): { bg: string; fg: string } {
  const norm = Math.max(-1, Math.min(1, (val - med) / Math.max(4, span)));
  if (norm >= 0) {
    const t = Math.pow(norm, 0.85);
    return { bg: interpAbove(t), fg: t > 0.56 ? '#ffffff' : '#161616' };
  }
  const t = Math.pow(Math.abs(norm), 0.85);
  return { bg: interpBelow(t), fg: t > 0.54 ? '#ffffff' : '#161616' };
}

/**
 * Display only: hyphens become non-breaking hyphens (U+2011), so "Non-Paternalism" never breaks as "Non-" /
 * "Paternalism" in a heading or column head. The data keeps its plain hyphens.
 */
export function noBreakHyphens(text: string): string {
  return text.replaceAll('-', '\u2011');
}

/**
 * Display only: a model name that never breaks across lines (non-breaking spaces and hyphens), so a title wraps
 * between names, never inside one ("Claude Fable" / "5.2"). Model names are short enough to fit any card.
 */
export function displayModelName(name: string): string {
  return noBreakHyphens(name).replaceAll(' ', '\u00a0');
}
