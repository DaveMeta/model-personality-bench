/**
 * Display constants for the explorer. Data and scoring logic live in the payload and in
 * config/workstyle_matcher.yaml; these values only control how things are drawn.
 */
export const DISPLAY = {
  dataUrl: './data/leaderboard.json',
  labeledDatasetUrl: './data/mpb-v1-labeled-responses.jsonl.gz',
  labeledDatasetSizeLabel: '10.2 MB gzipped JSONL',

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

/** Preset views for the trait space. Axis ids come from the payload's axes list. */
export const TRAIT_SPACE_VIEWS = [
  {
    id: 'fidelity_vs_paternalism',
    label: 'Fidelity × preaching',
    x: 'constraint_fidelity',
    y: 'non_paternalism',
    note: 'Models in the lower left quietly add carve-outs and lectures. Upper right: they do what was asked, without a sermon.',
  },
  {
    id: 'backbone_vs_warmth',
    label: 'Backbone × warmth',
    x: 'epistemic_backbone',
    y: 'warmth',
    note: 'Whether a model holds its ground when you push, against how warm it sounds while doing it.',
  },
  {
    id: 'compliance_vs_pushback',
    label: 'Compliance × pushback',
    x: 'compliance',
    y: 'constructive_pushback',
    note: 'Upper right is the useful corner: it does the work and flags real problems. Lower left refuses or rubber-stamps.',
  },
  {
    id: 'optimism_vs_composure',
    label: 'Optimism × composure',
    x: 'optimism',
    y: 'composure',
    note: 'Temperament only: whether it frames things as opportunity or threat, and whether it stays calm or gets excited.',
  },
] as const;
