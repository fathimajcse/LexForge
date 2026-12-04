import { useState } from 'react';
import { Search, Loader2, Info } from 'lucide-react';
import { supabase, isBackendConfigured } from '@/lib/supabase';
import type { CorpusRow } from '@/lib/types';

const JURISDICTION_OPTIONS = [
  'European Union (GDPR)',
  'United States (federal)',
  'California (CCPA/CPRA)',
  'United Kingdom (UK GDPR)',
  'Canada (PIPEDA)',
  'Brazil (LGPD)',
  'Singapore (PDPA)',
];

interface Props {
  corpora: CorpusRow[];
  activeCorpusId: string | null;
  onAnalysisStarted: (id: string) => void;
}

export default function FeatureForm({
  corpora,
  activeCorpusId,
  onAnalysisStarted,
}: Props) {
  const [feature, setFeature] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleJurisdiction = (j: string) => {
    setSelected((prev) =>
      prev.includes(j) ? prev.filter((x) => x !== j) : [...prev, j],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isBackendConfigured) {
      setError('The app is not connected to its backend. Reload after the project is rebuilt.');
      return;
    }
    if (!activeCorpusId) {
      setError('Upload and select a corpus first.');
      return;
    }
    if (feature.trim().length < 20) {
      setError('Describe the feature in at least 20 characters.');
      return;
    }
    if (selected.length === 0) {
      setError('Select at least one jurisdiction.');
      return;
    }
    setSubmitting(true);
    const { data, error: err } = await supabase
      .from('analyses')
      .insert({
        corpus_id: activeCorpusId,
        feature_description: feature.trim(),
        jurisdictions: selected,
        status: 'pending',
      })
      .select('id')
      .single();
    setSubmitting(false);
    if (err || !data) {
      setError(err?.message ?? 'Could not start the analysis.');
      return;
    }
    setFeature('');
    setSelected([]);
    onAnalysisStarted(data.id);
  };

  return (
    <section aria-labelledby="feature-heading" className="card">
      <div className="flex items-center gap-2">
        <Search className="h-5 w-5 text-navy-700" aria-hidden />
        <h2 id="feature-heading" className="heading">
          2. Enter Feature
        </h2>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
        <div>
          <label htmlFor="feature-description" className="label">
            Proposed product feature
          </label>
          <textarea
            id="feature-description"
            className="input mt-1 min-h-[96px]"
            value={feature}
            onChange={(e) => setFeature(e.target.value)}
            placeholder="e.g. A cross-border analytics dashboard that lets EU and US admins view end-user behavioural data, with a 90-day retention window and optional account deletion."
            aria-describedby="feature-help"
          />
          <p id="feature-help" className="mt-1 text-xs text-navy-600">
            Be specific about data flows, retention, and user-facing behaviour —
            the analysis is only as good as the description.
          </p>
        </div>

        <fieldset>
          <legend className="label">Relevant jurisdictions</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {JURISDICTION_OPTIONS.map((j) => {
              const checked = selected.includes(j);
              return (
                <label
                  key={j}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors ${
                    checked
                      ? 'border-navy-700 bg-navy-700 text-white'
                      : 'border-navy-300 bg-white text-navy-800 hover:bg-navy-100'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() => toggleJurisdiction(j)}
                  />
                  {j}
                </label>
              );
            })}
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="btn-primary w-full sm:w-auto"
          disabled={submitting}
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Search className="h-4 w-4" aria-hidden />
          )}
          {submitting ? 'Starting…' : 'Start analysis'}
        </button>
      </form>

      <div className="mt-4 flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-sm text-navy-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden />
        <p>
          Analysis runs in four coordinated stages on the server. Every legal
          claim shown afterwards is backed by verbatim text from your uploaded
          corpus — if the corpus does not cover a question, LexForge says
          “Insufficient evidence in provided corpus” rather than inventing a
          citation.
        </p>
      </div>
    </section>
  );
}
