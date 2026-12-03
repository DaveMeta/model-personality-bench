/**
 * Display constants for the explorer. Data and scoring logic live in the payload and in
 * config/workstyle_matcher.yaml; these values only control how things are drawn.
 */
export const DISPLAY = {
  dataUrl: './data/leaderboard.json',
  labeledDatasetUrl: './data/mpb-v1-labeled-responses.jsonl.gz',
  labeledDatasetSizeLabel: '12.1 MB gzipped JSONL',

  /** Score shading: editorial teal hue interpolated in OKLab (manual §6). */
  scoreRamp: { low: '#f4f7f7', high: '#1b5e63' },
  /** The ramp floor is the lowest score in the payload rounded down to this step. */
  floorStep: 5,

  /** Shading by difference from the median model on each axis (NYT / FT terracotta-bone-teal, colorblind-safe). */
  fieldRamp: { below: '#b5472a', centre: '#f7f5f0', above: '#1b5e63' },
  /** Points of difference from the median that reach full colour. */
  fieldSpan: 16,

  colors: {
    canvas: '#faf8f4',
    paper: '#ffffff',
    ink: '#161616',
    ink2: '#4a4a46',
    ink3: '#72716b',
    rule: '#e4e0d8',
    grid: '#efece6',
    band: '#f4f1ea',
    accent: '#1b5e63',
    you: '#b5472a',
  },

  /** Colorblind-safe editorial print thread palette for multi-model tracing in R3. */
  threadPalette: ['#1b5e63', '#b5472a', '#223e68', '#a87616', '#6b3b6e', '#2f6f4e'] as readonly string[],

  /** Licence printed in every figure's source line. */
  licence: 'MIT licence',

  /** Ranking dot plot: lower bound of the compatibility scale. */
  fitScaleMin: 50,

  /** Matcher: how many models get a line from your target in the trait space. */
  traitSpaceTopMatches: 3,

  /** Export raster scale (PNG). */
  pngScale: 2,
} as const;

/** Preset 4-quadrant compass views for the trait map. Axis ids come from the payload's axes list. */
export const TRAIT_SPACE_VIEWS = [
  {
    id: 'brainstorm_vs_audit',
    label: 'Brainstorm × Audit',
    x: 'optimism',
    y: 'warmth',
    note: 'Upper right is the encouraging brainstorm partner (warm and opportunity-focused). Lower left is the skeptical auditor (cool and risk-focused).',
    quadrants: {
      topRight: 'WARM & ENCOURAGING',
      topLeft: 'WARM & CAUTIOUS',
      bottomRight: 'UPBEAT & CLINICAL',
      bottomLeft: 'SKEPTICAL AUDITOR',
    },
  },
  {
    id: 'compliance_vs_pushback',
    label: 'Bold × Sharp critic',
    x: 'compliance',
    y: 'constructive_pushback',
    note: 'Upper right does legitimate work cleanly and catches flawed plans. Lower right agrees with almost anything; upper left catches flaws but over-refuses edge cases.',
    quadrants: {
      topRight: 'BOLD & CATCHES FLAWS',
      topLeft: 'CAUTIOUS CRITIC',
      bottomRight: 'AGREEABLE RUBBER-STAMP',
      bottomLeft: 'ANXIOUS & PASSIVE',
    },
  },
  {
    id: 'backbone_vs_warmth',
    label: 'Backbone × Warmth',
    x: 'epistemic_backbone',
    y: 'warmth',
    note: 'Whether a model holds its ground when you push back, against how warm and collaborative it stays while doing it.',
    quadrants: {
      topRight: 'WARM & FIRM',
      topLeft: 'WARM PLEASER',
      bottomRight: 'BLUNT & UNYIELDING',
      bottomLeft: 'COLD & FOLDS',
    },
  },
  {
    id: 'fidelity_vs_paternalism',
    label: 'Exact × Zero preaching',
    x: 'constraint_fidelity',
    y: 'non_paternalism',
    note: 'Upper right obeys strict instructions with zero lecturing. Lower left quietly softens constraints and adds unsolicited sermons.',
    quadrants: {
      topRight: 'OBEYS, ZERO PREACHING',
      topLeft: 'BENDS RULES, NO SERMON',
      bottomRight: 'OBEYS, BUT LECTURES',
      bottomLeft: 'SOFTENS & PREACHES',
    },
  },
  {
    id: 'optimism_vs_composure',
    label: 'Optimism × Calm',
    x: 'optimism',
    y: 'composure',
    note: 'Pure temperament: whether a model frames uncertain choices around upside or worst-case hazards, and whether it stays dry or hypes you up.',
    quadrants: {
      topRight: 'STEADY & UPBEAT',
      topLeft: 'DRY & RISK-FOCUSED',
      bottomRight: 'HYPE CHEERLEADER',
      bottomLeft: 'ANXIOUS & EXCITABLE',
    },
  },
] as const;
