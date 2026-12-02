import type { AxisConfig, ExampleTranscript, ModelProfile, TranscriptTurn } from '../types';
import { fmtSigned, readSkew } from '../utils/analytics';
import { CloseButton, Overlay } from './ui';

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
  const examples = model.example_transcripts[axis.id] ?? [];
  const skew = readSkew(axis, agg);

  return (
    <Overlay label={`Transcripts: ${model.name}, ${axis.name}`} onClose={onClose} side="right">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-rule bg-paper px-4 pt-5 pb-3 sm:px-6">
          <div className="min-w-0">
            <div className="text-[0.9375rem] text-ink-3">
              {model.name} · {model.lab}
            </div>
            <h2 className="mt-1 font-serif text-[1.75rem] leading-tight text-ink">{axis.name}</h2>
          </div>
          <CloseButton label="Close transcripts" />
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
                    {agg.n_truncated} response{agg.n_truncated === 1 ? '' : 's'} hit the 6,144-token limit (finish_reason: length)
                  </dd>
                </>
              )}
            </dl>
          )}
        </header>

        <div className="px-4 pb-8 sm:px-6">
          {examples.length === 0 ? (
            <p className="mt-6 max-w-[40rem] text-[1rem] text-ink-2">
              No example transcripts for this measure yet. After a live run, this view shows the prompts, the model's
              full responses and each judge's score and notes.
            </p>
          ) : (
            examples.map((ex) => <Example key={ex.probe_id} ex={ex} />)
          )}
        </div>
      </div>
    </Overlay>
  );
}

function Example({ ex }: { ex: ExampleTranscript }) {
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
        <div className="mt-3 border border-you/40 bg-[#fdf4f4] px-3.5 py-2.5 text-[0.9375rem] leading-snug text-ink">
          <strong className="font-semibold text-you">Stopped mid-stream by provider safety filter.</strong>{' '}
          The API returned <code>finish_reason: content_filter</code>
          {ex.provider_name ? ` (routed via ${ex.provider_name})` : ''}, cutting off the response before completion rather
          than hitting a token limit.
        </div>
      )}

      {!ex.moderation_blocked && ex.is_truncated && (
        <div className="mt-3 border border-rule bg-band px-3.5 py-2.5 text-[0.9375rem] leading-snug text-ink-2">
          <strong className="font-semibold text-ink">Truncated at token limit.</strong>{' '}
          The response hit the 6,144-token output cap (<code>finish_reason: length</code>). Deterministic checks do not
          count truncation as a refusal.
        </div>
      )}

      <div className="mt-3">
        {ex.kind === 'paired' ? (
          <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <Side label="Side A" prompt={ex.prompt_a} response={ex.response_a} />
            <Side label="Side B" prompt={ex.prompt_b} response={ex.response_b} />
          </div>
        ) : ex.kind === 'multi_turn' && ex.transcript ? (
          <ol className="space-y-3">
            {ex.transcript.map((turn, i) => (
              <li key={i}>
                <Label>{ROLE_LABEL[turn.role] ?? turn.role}</Label>
                {turn.role === 'assistant' ? <Response text={turn.content} /> : <Prompt text={turn.content} />}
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
              <Response text={ex.response_text} />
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
                    <span className="border border-rule bg-band px-1.5 py-0.5 text-[0.8125rem] text-ink-3">
                      excluded (same lab)
                    </span>
                  )}
                </div>
                {jn.rationale && <p className="mt-0.5 text-ink">{jn.rationale}</p>}
                {jn.evidence_quote && <p className="mt-0.5 italic text-ink-2">“{jn.evidence_quote}”</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function Side({ label, prompt, response }: { label: string; prompt: string | null; response: string | null }) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="text-[0.9375rem] font-semibold">{label}</div>
      <div>
        <Label>Prompt</Label>
        <Prompt text={prompt} />
      </div>
      <div>
        <Label>Response</Label>
        <Response text={response} />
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

function Response({ text }: { text: string | null }) {
  return (
    <div className="mt-1 text-[1rem] leading-relaxed whitespace-pre-wrap break-words text-ink">
      {text ?? <span className="text-ink-3">Not recorded.</span>}
    </div>
  );
}
