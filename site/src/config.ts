/**
 * Display constants for the explorer. Data and scoring logic live in the payload and in
 * config/workstyle_matcher.yaml; these values only control how things are drawn.
 */
export const DISPLAY = {
  dataUrl: './data/leaderboard.json',

  /** Score shading: one blue hue, interpolated in OKLab so lightness changes evenly (manual §6). */
  scoreRamp: { low: '#f4f7fb', high: '#24467f' },
  /** The ramp floor is the lowest score in the payload rounded down to this step. */
  floorStep: 5,

  /** Shading by difference from the median model on each axis (diverging, colorblind-safe). */
  fieldRamp: { below: '#7a4a12', centre: '#f5f5f0', above: '#1d3a6b' },
  /** Points of difference from the median that reach full colour. */
  fieldSpan: 20,

  colors: {
    paper: '#ffffff',
    ink: '#1d1d1f',
    ink2: '#45474d',
    ink3: '#62656c',
    rule: '#e2e2e2',
    grid: '#efefef',
    band: '#f6f6f6',
    accent: '#1d3a6b',
    you: '#a00000',
  },

  /** Licence printed in every figure's source line. */
  licence: 'MIT licence',

  /** Ranking dot plot: lower bound of the compatibility scale. */
  fitScaleMin: 50,

  /** Matcher: how many models get a line from your target in the trait space. */
  traitSpaceTopMatches: 3,

  /** Export raster scale (PNG). */
  pngScale: 2,

  /** Reproduction commands shown in the method section. */
  reproduce: [
    'uv sync --extra dev',
    'uv run mpb validate-dataset',
    'uv run mpb estimate-cost --mode pilot',
    'doppler run -- uv run mpb run --mode pilot --confirm-spend',
    'doppler run -- uv run mpb score --run-id pilot_v1 --with-judges --confirm-spend',
    'uv run mpb aggregate --run-id pilot_v1 --out site/public/data/leaderboard.json',
  ],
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
