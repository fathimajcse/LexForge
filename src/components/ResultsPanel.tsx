import { useState } from 'react';
import {
  Loader2,
  ShieldAlert,
  AlertTriangle,
  Scale,
  FileCode2,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { callGeminiAnalyze } from '@/lib/api';
import type {
  AnalysisRow,
  AmendmentRow,
  Conflict,
  RetrievedClause,
} from '@/lib/types';

interface Props {
  analysis: AnalysisRow;
  amendments: AmendmentRow[];
  onChanged: () => void;
}

const severityStyles: Record<string, string> = {
  high: 'bg-red-100 text-red-800 border-red-200',
  medium: 'bg-amber-100 text-amber-800 border-amber-200',
  low: 'bg-green-100 text-green-800 border-green-200',
};

const resolutionStyles: Record<string, string> = {
  resolved: 'bg-green-100 text-green-800 border-green-200',
  still_conflicting: 'bg-amber-100 text-amber-800 border-amber-200',
  new_conflict: 'bg-red-100 text-red-800 border-red-200',
};

export default function ResultsPanel({ analysis, amendments, onChanged }: Props) {
  const result = analysis.result;
  const [amendmentText, setAmendmentText] = useState('');
  const [submittingAmendment, setSubmittingAmendment] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const submitAmendment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (amendmentText.trim().length < 20) {
      setError('Describe the amendment in at least 20 characters.');
      return;
    }
    setSubmittingAmendment('new');
    const { data, error: err } = await supabase
      .from('amendments')
      .insert({ analysis_id: analysis.id, description: amendmentText.trim() })
      .select('id')
      .single();
    if (err || !data) {
      setError(err?.message ?? 'Could not record the amendment.');
      setSubmittingAmendment(null);
      return;
    }
    setAmendmentText('');
    try {
      await callGeminiAnalyze({ mode: 'amendment', amendmentId: data.id });
      setSubmittingAmendment(null);
      onChanged();
    } catch (amendErr) {
      setSubmittingAmendment(null);
      setError(
        amendErr instanceof Error
          ? amendErr.message
          : 'Re-evaluation failed.',
      );
      onChanged();
    }
  };

  const rerunAmendment = async (amendmentId: string) => {
    setSubmittingAmendment(amendmentId);
    setError(null);
    try {
      await callGeminiAnalyze({ mode: 'amendment', amendmentId });
      setSubmittingAmendment(null);
      onChanged();
    } catch (err) {
      setSubmittingAmendment(null);
      setError(err instanceof Error ? err.message : 'Re-evaluation failed.');
    }
  };

  if (analysis.status === 'processing') {
    return <ProcessingState />;
  }
  if (analysis.status === 'error') {
    return (
      <section aria-labelledby="results-heading" className="card">
        <h2 id="results-heading" className="heading">
          Analysis failed
        </h2>
        <p role="alert" className="mt-2 text-sm text-red-700">
          {analysis.error ?? 'An unexpected error occurred.'}
        </p>
        <p className="mt-2 text-sm text-navy-600">
          Adjust the corpus or feature description and start a new analysis.
        </p>
      </section>
    );
  }
  if (!result) return null;

  return (
    <section aria-labelledby="results-heading" className="space-y-6">
      <h2 id="results-heading" className="sr-only">
        Analysis results
      </h2>

      {result.insufficient_evidence ? (
        <div className="card border-amber-300 bg-amber-50">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" aria-hidden />
            <div>
              <p className="font-semibold text-amber-900">
                Insufficient evidence in provided corpus.
              </p>
              <p className="mt-1 text-sm text-amber-800">
                {result.message ??
                  'No clauses in the uploaded corpus impose obligations on this feature for the selected jurisdictions. LexForge will not fabricate citations.'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          <RetrievedClauses clauses={result.retrieved ?? []} />
          <ConflictMatrix conflicts={result.conflicts ?? []} />
          {result.architecture && (
            <ArchitectureSection architecture={result.architecture} />
          )}
          {result.architecture && (
            <AmendmentSection
              analysis={analysis}
              amendments={amendments}
              amendmentText={amendmentText}
              setAmendmentText={setAmendmentText}
              submitAmendment={submitAmendment}
              rerunAmendment={rerunAmendment}
              submittingAmendment={submittingAmendment}
              error={error}
            />
          )}
        </>
      )}
    </section>
  );
}

function ProcessingState() {
  return (
    <section className="card" aria-live="polite">
      <div className="flex items-center gap-3">
        <Loader2 className="h-5 w-5 animate-spin text-navy-700" aria-hidden />
        <div>
          <p className="font-semibold text-navy-900">
            Running four-stage analysis…
          </p>
          <p className="mt-1 text-sm text-navy-600">
            Regulatory Retrieval → Conflict Analysis → Architecture Generation →
            Amendment Re-evaluation readiness. This can take up to a minute.
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {['Regulatory Retrieval', 'Conflict Analysis', 'Architecture Generation'].map(
          (stage, i) => (
            <div key={stage} className="flex items-center gap-2 text-sm text-navy-700">
              <span
                className="inline-block h-2 w-2 rounded-full bg-navy-300"
                style={{ animation: `pulse 1.5s ${i * 0.3}s infinite` }}
                aria-hidden
              />
              {stage}
            </div>
          ),
        )}
      </div>
    </section>
  );
}

function RetrievedClauses({ clauses }: { clauses: RetrievedClause[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (clauses.length === 0) return null;
  return (
    <div className="card">
      <div className="flex items-center gap-2">
        <Scale className="h-5 w-5 text-navy-700" aria-hidden />
        <h3 className="heading">Retrieved statutory clauses</h3>
        <span className="ml-auto text-sm text-navy-600">
          {clauses.length} clause{clauses.length === 1 ? '' : 's'}
        </span>
      </div>
      <ul className="mt-4 space-y-3">
        {clauses.map((c) => (
          <li key={c.clause_id} className="rounded-lg border border-navy-100 p-3">
            <p className="text-sm font-semibold text-navy-900">
              {c.citation}
              <span className="ml-2 font-normal text-navy-500">{c.document}</span>
            </p>
            <blockquote className="mt-1 border-l-2 border-navy-300 pl-3 text-sm leading-relaxed text-navy-900">
              “{c.verbatim}”
            </blockquote>
            <p className="mt-1 text-sm text-navy-700">
              <span className="font-medium">Why it applies: </span>
              {c.relevance}
            </p>
            <button
              type="button"
              className="btn-ghost mt-2 text-xs"
              onClick={() => setOpenId(openId === c.clause_id ? null : c.clause_id)}
            >
              {openId === c.clause_id ? 'Hide' : 'Show'} full verbatim text
            </button>
            {openId === c.clause_id && (
              <blockquote className="mt-2 rounded-md bg-navy-50 p-3 text-sm leading-relaxed text-navy-900">
                “{c.verbatim}”
              </blockquote>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ConflictMatrix({ conflicts }: { conflicts: Conflict[] }) {
  if (conflicts.length === 0) {
    return (
      <div className="card">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-green-700" aria-hidden />
          <h3 className="heading">Conflict matrix</h3>
        </div>
        <p className="mt-2 text-sm text-navy-700">
          No conflicting obligations were identified between the retrieved
          clauses for this feature.
        </p>
      </div>
    );
  }
  return (
    <div className="card overflow-x-auto">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden />
        <h3 className="heading">Conflict matrix</h3>
        <span className="ml-auto text-sm text-navy-600">
          {conflicts.length} conflict{conflicts.length === 1 ? '' : 's'}
        </span>
      </div>
      <table className="mt-4 w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="border-b border-navy-200 text-xs uppercase tracking-wide text-navy-600">
            <th scope="col" className="py-2 pr-3">Jurisdictions</th>
            <th scope="col" className="py-2 pr-3">Statutory clauses</th>
            <th scope="col" className="py-2 pr-3">Conflicting obligations</th>
            <th scope="col" className="py-2 pr-3">Explanation</th>
            <th scope="col" className="py-2">Severity</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-navy-100">
          {conflicts.map((c, i) => (
            <tr key={i} className="align-top">
              <td className="py-3 pr-3 font-medium text-navy-900">
                {c.jurisdiction_a} ↔ {c.jurisdiction_b}
              </td>
              <td className="py-3 pr-3 text-navy-800">
                {c.clause_a_citation}
                <br />
                {c.clause_b_citation}
              </td>
              <td className="py-3 pr-3 text-navy-800">
                <p>
                  <span className="font-medium">{c.jurisdiction_a}:</span>{' '}
                  {c.obligation_a}
                </p>
                <p className="mt-1">
                  <span className="font-medium">{c.jurisdiction_b}:</span>{' '}
                  {c.obligation_b}
                </p>
              </td>
              <td className="py-3 pr-3 text-navy-800">{c.conflict_explanation}</td>
              <td className="py-3">
                <span
                  className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${severityStyles[c.severity] ?? severityStyles.low}`}
                >
                  {c.severity}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ArchitectureSection({ architecture }: { architecture: NonNullable<AnalysisRow['result']>['architecture'] }) {
  if (!architecture) return null;
  return (
    <div className="card">
      <div className="flex items-center gap-2">
        <FileCode2 className="h-5 w-5 text-navy-700" aria-hidden />
        <h3 className="heading">Architecture &amp; policy specification</h3>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <article>
          <h4 className="text-sm font-semibold uppercase tracking-wide text-navy-600">
            Technical architecture
          </h4>
          <Markdownish text={architecture.architecture} />
        </article>
        <article>
          <h4 className="text-sm font-semibold uppercase tracking-wide text-navy-600">
            Policy specification
          </h4>
          <Markdownish text={architecture.policy_specification} />
        </article>
      </div>
      {architecture.traceability.length > 0 && (
        <div className="mt-4 rounded-lg bg-navy-50 p-4">
          <h4 className="flex items-center gap-2 text-sm font-semibold text-navy-900">
            <Link2 className="h-4 w-4" aria-hidden />
            Traceability — every claim back to its statutory source
          </h4>
          <ul className="mt-2 space-y-1 text-sm text-navy-800">
            {architecture.traceability.map((t, i) => (
              <li key={i}>
                <span className="font-medium">{t.citation}</span> — {t.claim}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Markdownish({ text }: { text: string }) {
  if (!text) {
    return <p className="mt-2 text-sm text-navy-600">No content generated.</p>;
  }
  return (
    <div className="mt-2 space-y-2 text-sm leading-relaxed text-navy-900">
      {text
        .split(/\n{2,}/)
        .map((block, i) => {
          const trimmed = block.trim();
          if (trimmed.startsWith('### ')) {
            return (
              <h5 key={i} className="font-semibold text-navy-900">
                {trimmed.slice(4)}
              </h5>
            );
          }
          if (trimmed.startsWith('## ')) {
            return (
              <h4 key={i} className="font-semibold text-navy-900">
                {trimmed.slice(3)}
              </h4>
            );
          }
          if (/^[-*] /m.test(trimmed) && trimmed.split('\n').every((l) => /^[-*] /.test(l.trim()))) {
            return (
              <ul key={i} className="list-disc space-y-1 pl-5">
                {trimmed.split('\n').map((line, j) => (
                  <li key={j}>{line.trim().slice(2)}</li>
                ))}
              </ul>
            );
          }
          return <p key={i}>{trimmed}</p>;
        })}
    </div>
  );
}

interface AmendmentSectionProps {
  analysis: AnalysisRow;
  amendments: AmendmentRow[];
  amendmentText: string;
  setAmendmentText: (v: string) => void;
  submitAmendment: (e: React.FormEvent) => void;
  rerunAmendment: (id: string) => void;
  submittingAmendment: string | null;
  error: string | null;
}

function AmendmentSection({
  amendments,
  amendmentText,
  setAmendmentText,
  submitAmendment,
  rerunAmendment,
  submittingAmendment,
  error,
}: AmendmentSectionProps) {
  return (
    <div className="card">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-5 w-5 text-navy-700" aria-hidden />
        <h3 className="heading">4. Simulated regulatory amendment</h3>
      </div>

      <form onSubmit={submitAmendment} noValidate className="mt-4">
        <label htmlFor="amendment-text" className="label">
          Describe the simulated amendment
        </label>
        <textarea
          id="amendment-text"
          className="input mt-1 min-h-[80px]"
          value={amendmentText}
          onChange={(e) => setAmendmentText(e.target.value)}
          placeholder="e.g. The EU regulation is amended so that the retention period in Article 5 is extended from 6 months to 24 months."
          aria-describedby={error ? 'amendment-error' : undefined}
        />
        {error && (
          <p id="amendment-error" role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn-primary mt-3"
          disabled={submittingAmendment !== null}
        >
          {submittingAmendment === 'new' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <ShieldAlert className="h-4 w-4" aria-hidden />
          )}
          {submittingAmendment === 'new'
            ? 'Re-evaluating…'
            : 'Inject amendment & re-evaluate'}
        </button>
      </form>

      {amendments.length > 0 && (
        <div className="mt-6 space-y-4">
          {amendments.map((am) => (
            <article key={am.id} className="rounded-lg border border-navy-100 p-4">
              <p className="text-sm font-semibold text-navy-900">
                Amendment
                <span className="ml-2 font-normal text-navy-500">
                  {new Date(am.created_at).toLocaleString()}
                </span>
              </p>
              <blockquote className="mt-1 border-l-2 border-navy-300 pl-3 text-sm text-navy-800">
                {am.description}
              </blockquote>

              {!am.reevaluation && (
                <div className="mt-3">
                  <button
                    type="button"
                    className="btn-secondary text-sm"
                    onClick={() => rerunAmendment(am.id)}
                    disabled={submittingAmendment !== null}
                  >
                    {submittingAmendment === am.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <ShieldAlert className="h-4 w-4" aria-hidden />
                    )}
                    Run re-evaluation
                  </button>
                </div>
              )}

              {am.reevaluation && (
                <div className="mt-3 space-y-3">
                  {am.reevaluation.affected_conflicts.length === 0 &&
                    am.reevaluation.evidence_gaps.length === 0 && (
                      <p className="text-sm text-navy-700">
                        The amendment does not change any identified conflict.
                      </p>
                    )}
                  {am.reevaluation.affected_conflicts.map((a, i) => (
                    <div key={i} className="rounded-md bg-navy-50 p-3">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${resolutionStyles[a.resolution] ?? ''}`}
                      >
                        {a.resolution.replace('_', ' ')}
                      </span>
                      <p className="mt-2 text-sm font-medium text-navy-900">
                        {a.original_conflict_summary}
                      </p>
                      <p className="mt-1 text-sm text-navy-800">{a.explanation}</p>
                    </div>
                  ))}
                  {am.reevaluation.evidence_gaps.length > 0 && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
                      <p className="text-sm font-semibold text-amber-900">
                        Evidence gaps
                      </p>
                      <ul className="mt-1 list-disc pl-5 text-sm text-amber-800">
                        {am.reevaluation.evidence_gaps.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
