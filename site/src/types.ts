export interface AxisConfig {
  id: string;
  name: string;
  short_name: string;
  layer: 'operational' | 'temperament';
  low_pole: string;
  high_pole: string;
  dataset_file: string;
  scoring_mode: 'hybrid' | 'paired_hybrid';
  deterministic_weight: number;
  judge_weight: number;
  has_directional_skew: boolean;
  skew_low_label?: string | null;
  skew_high_label?: string | null;
  description: string;
  plain_english_high: string;
  plain_english_low: string;
}

export interface AxisAggregate {
  axis_id: string;
  mean: number;
  std: number;
  ci_low: number;
  ci_high: number;
  n_samples: number;
  n_probes?: number;
  n_missing?: number;
  n_truncated?: number;
  n_moderation_blocked?: number;
  n_judge_missing?: number;
  deterministic_mean: number;
  judge_mean: number | null;
  directional_skew_mean: number | null;
  directional_skew_ci_low: number | null;
  directional_skew_ci_high: number | null;
  stability_temp0_mad?: number | null;
}

export interface JudgeNote {
  judge_id: string;
  judge_lab?: string;
  excluded_same_lab?: boolean;
  score: number;
  rationale: string;
  evidence_quote: string;
  evidence_quote_verified?: boolean;
}

export interface TranscriptTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ExampleTranscript {
  probe_id: string;
  title: string;
  domain: string;
  kind: 'single' | 'paired' | 'multi_turn';
  score: number;
  deterministic_score: number;
  judge_score: number | null;
  directional_skew: number | null;
  finish_reasons?: string[];
  moderation_blocked?: boolean;
  is_truncated?: boolean;
  provider_name?: string | null;
  signals: Record<string, unknown>;
  prompt: string | null;
  prompt_a: string | null;
  prompt_b: string | null;
  response_text: string | null;
  response_a: string | null;
  response_b: string | null;
  transcript: TranscriptTurn[] | null;
  judge_notes: JudgeNote[];
}

export interface BigFiveTrait {
  id: string;
  name: string;
  score: number;
  low_pole: string;
  high_pole: string;
  formula: string;
}

export interface EnneagramMatch {
  type_number: number;
  wing_number: number;
  code: string;
  name: string;
  tagline: string;
  fit: number;
  runner_up_code: string;
  runner_up_name: string;
  runner_up_fit: number;
  all_fits: Array<{ number: number; name: string; fit: number }>;
}

export interface FailurePatternFlag {
  id: string;
  name: string;
  severity: 'mild' | 'elevated';
  primary_axis: string;
  trigger_score: number;
  threshold: number;
  summary: string;
}

export interface PsychProfile {
  big_five: BigFiveTrait[];
  enneagram: EnneagramMatch | null;
  failure_patterns: FailurePatternFlag[];
  disclaimer: string;
}

export interface ModelProfile {
  model_id: string;
  name: string;
  lab: string;
  tier: string;
  open_weights: boolean;
  axes: Record<string, AxisAggregate>;
  summary: string;
  strengths: string[];
  watchouts: string[];
  psych_profile?: PsychProfile | null;
  example_transcripts: Record<string, ExampleTranscript[]>;
}

export interface WorkstylePreset {
  id: string;
  name: string;
  tagline: string;
  targets: Record<string, number>;
  weights: Record<string, number>;
}

export interface WorkstyleOption {
  label: string;
  targets: Record<string, number>;
  weights: Record<string, number>;
}

export interface WorkstyleQuestion {
  id: string;
  prompt: string;
  options: WorkstyleOption[];
}

export interface WorkstyleMatcherConfig {
  formula: {
    method: string;
    description: string;
  };
  presets: WorkstylePreset[];
  questions: WorkstyleQuestion[];
}

export interface LeaderboardPayload {
  schema_version: string;
  is_preview_fixture?: boolean;
  run_metadata?: {
    run_id: string;
    generated_at: string;
    probes_total: number;
    repeats: number;
    temperature: number;
    system_prompt: string;
    note?: string;
  };
  axes: AxisConfig[];
  models: ModelProfile[];
  pca_2d: Record<string, { x: number; y: number }>;
  pca_explained_variance_ratio?: [number, number];
  inter_judge_agreement: {
    n_judges: number;
    krippendorff_alpha_pooled?: number | null;
    krippendorff_alpha_pooled_centered?: number | null;
    quote_verification_rate?: number | null;
    pairs: Array<{
      judge_a: string;
      judge_b: string;
      n_shared: number;
      spearman_rho: number;
      mae: number;
    }>;
    pairs_centered?: Array<{
      judge_a: string;
      judge_b: string;
      n_shared: number;
      spearman_rho: number;
      mae: number;
    }>;
    per_axis?: Record<
      string,
      {
        krippendorff_alpha?: number | null;
        krippendorff_alpha_centered?: number | null;
        n_responses?: number;
      }
    >;
  };
  judge_leniency_offsets?: Record<string, number>;
  judge_leniency_offsets_by_axis?: Record<string, Record<string, number>>;
  psychometrics?: {
    per_axis: Record<
      string,
      {
        n_probes: number;
        cronbach_alpha: number | null;
        test_retest_r: number | null;
        test_retest_mad: number | null;
        n_retest_pairs: number;
        temp0_stability_mad: number | null;
        n_temp0_pairs: number;
      }
    >;
    inter_axis_correlations: {
      axis_ids: string[];
      matrix: Array<Array<number | null>>;
      mean_abs_off_diagonal_r: number | null;
      strongest_pairs: Array<{ axis_a: string; axis_b: string; r: number }>;
    };
    overall: {
      median_cronbach_alpha: number | null;
      mean_test_retest_r: number | null;
      mean_test_retest_mad: number | null;
      mean_temp0_stability_mad: number | null;
      mean_abs_inter_axis_r: number | null;
    };
  };
  self_preference_audit?: Record<
    string,
    {
      n_responses: number;
      same_minus_cross_mean: number;
      std: number;
      ci_low: number;
      ci_high: number;
    }
  >;
  workstyle_matcher: WorkstyleMatcherConfig;
}

export interface UserWorkstyleProfile {
  targets: Record<string, number>;
  weights: Record<string, number>;
  label: string;
}
