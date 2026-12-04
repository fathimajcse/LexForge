import { useCallback, useEffect, useState } from 'react';
import { Scale, ShieldCheck, Loader2 } from 'lucide-react';
import { supabase, isBackendConfigured } from '@/lib/supabase';
import { callGeminiAnalyze } from '@/lib/api';
import type {
  CorpusRow,
  DocumentRow,
  AnalysisRow,
  AmendmentRow,
} from '@/lib/types';
import NewCorpusForm from '@/components/NewCorpusForm';
import CorpusPanel from '@/components/CorpusPanel';
import FeatureForm from '@/components/FeatureForm';
import ResultsPanel from '@/components/ResultsPanel';
import AnalysisHistory from '@/components/AnalysisHistory';

export default function App() {
  const [corpora, setCorpora] = useState<CorpusRow[]>([]);
  const [activeCorpusId, setActiveCorpusId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [clauseCount, setClauseCount] = useState(0);
  const [analyses, setAnalyses] = useState<AnalysisRow[]>([]);
  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(null);
  const [amendments, setAmendments] = useState<AmendmentRow[]>([]);
  const [bootError, setBootError] = useState<string | null>(null);
  const [autoRunId, setAutoRunId] = useState<string | null>(null);

  const refreshCorpora = useCallback(async () => {
    if (!isBackendConfigured) return;
    const { data, error } = await supabase
      .from('corpora')
      .select('id, name, created_at')
      .order('created_at', { ascending: false });
    if (error) {
      setBootError(error.message);
      return;
    }
    setCorpora((data ?? []) as CorpusRow[]);
  }, []);

  const refreshCorpusData = useCallback(async (corpusId: string | null) => {
    if (!isBackendConfigured || !corpusId) {
      setDocuments([]);
      setClauseCount(0);
      return;
    }
    const [docsRes, clausesRes] = await Promise.all([
      supabase
        .from('documents')
        .select('id, corpus_id, filename, created_at')
        .eq('corpus_id', corpusId)
        .order('created_at', { ascending: false }),
      supabase
        .from('clauses')
        .select('id, corpus_id', { count: 'exact', head: true })
        .eq('corpus_id', corpusId),
    ]);
    setDocuments((docsRes.data ?? []) as DocumentRow[]);
    setClauseCount(clausesRes.count ?? 0);
  }, []);

  const refreshAnalyses = useCallback(async () => {
    if (!isBackendConfigured) return;
    const { data, error } = await supabase
      .from('analyses')
      .select(
        'id, corpus_id, feature_description, jurisdictions, status, result, error, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(25);
    if (!error) setAnalyses((data ?? []) as AnalysisRow[]);
  }, []);

  const refreshAmendments = useCallback(async (analysisId: string | null) => {
    if (!isBackendConfigured || !analysisId) {
      setAmendments([]);
      return;
    }
    const { data } = await supabase
      .from('amendments')
      .select('id, analysis_id, description, reevaluation, created_at')
      .eq('analysis_id', analysisId)
      .order('created_at', { ascending: true });
    setAmendments((data ?? []) as AmendmentRow[]);
  }, []);

  useEffect(() => {
    (async () => {
      await refreshCorpora();
      await refreshAnalyses();
    })();
  }, [refreshCorpora, refreshAnalyses]);

  useEffect(() => {
    refreshCorpusData(activeCorpusId);
  }, [activeCorpusId, refreshCorpusData]);

  useEffect(() => {
    refreshAmendments(activeAnalysisId);
  }, [activeAnalysisId, refreshAmendments]);

  // Run the four-stage analysis on the server once an analysis row exists.
  useEffect(() => {
    if (!autoRunId) return;
    let cancelled = false;
    (async () => {
      try {
        await callGeminiAnalyze({ mode: 'analyze', analysisId: autoRunId });
      } catch {
        // the analysis row carries the error for the UI
      } finally {
        if (!cancelled) {
          setAutoRunId(null);
          await refreshAnalyses();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [autoRunId, refreshAnalyses]);

  // Poll while any visible analysis is processing.
  useEffect(() => {
    const processing = analyses.some((a) => a.status === 'processing');
    if (!processing) return;
    const t = setInterval(refreshAnalyses, 5000);
    return () => clearInterval(t);
  }, [analyses, refreshAnalyses]);

  const activeAnalysis = analyses.find((a) => a.id === activeAnalysisId) ?? null;
  const activeCorpus = corpora.find((c) => c.id === activeCorpusId) ?? null;

  const handleAnalysisStarted = (id: string) => {
    setActiveAnalysisId(id);
    setAutoRunId(id);
    void refreshAnalyses();
  };

  const handleCorpusChange = (id: string | null) => {
    setActiveCorpusId(id);
  };

  return (
    <div className="min-h-screen bg-navy-50">
      <header className="bg-navy-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-5 sm:px-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy-700">
            <Scale className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight">LexForge</h1>
            <p className="text-sm text-navy-200">
              Cross-Jurisdictional Regulatory Conflict Resolver
            </p>
          </div>
          <span className="ml-auto hidden items-center gap-1.5 rounded-full bg-navy-800 px-3 py-1 text-xs text-navy-100 sm:flex">
            <ShieldCheck className="h-3.5 w-3.5 text-green-400" aria-hidden />
            Citations verified against your corpus
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {!isBackendConfigured && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 p-4 text-sm text-red-800">
            <span className="font-semibold">The app is not connected to its backend.</span>{' '}
            The environment configuration was lost when this workspace was reset.
            Rebuild or restart the project so the database connection settings are
            restored, then reload this page. Your stored corpora and analyses are
            safe in the database.
          </p>
        )}
        {bootError && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            Could not reach the database: {bootError}
          </p>
        )}

        <p className="disclaimer">
          LexForge produces compliance-engineering drafts, not formal legal counsel.
        </p>

        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          <div className="space-y-6">
            <section aria-labelledby="new-corpus-heading" className="card">
              <h2 id="new-corpus-heading" className="heading">
                Create corpus
              </h2>
              <p className="mb-3 text-sm text-navy-600">
                A corpus groups the regulatory documents for one analysis.
              </p>
              <NewCorpusForm
                onCreated={(id) => {
                  void refreshCorpora().then(() => setActiveCorpusId(id));
                }}
              />
              {corpora.length > 0 && activeCorpus && (
                <p className="mt-3 text-sm text-navy-600">
                  Selected: <span className="font-medium text-navy-900">{activeCorpus.name}</span>
                </p>
              )}
            </section>

            <CorpusPanel
              corpora={corpora}
              activeCorpusId={activeCorpusId}
              onCorpusChange={handleCorpusChange}
              documents={documents}
              clauseCount={clauseCount}
              onDataChanged={() => refreshCorpusData(activeCorpusId)}
            />

            <AnalysisHistory
              analyses={analyses.filter(
                (a) => !activeCorpusId || a.corpus_id === activeCorpusId,
              )}
              activeId={activeAnalysisId}
              onSelect={setActiveAnalysisId}
            />
          </div>

          <div className="space-y-6">
            <FeatureForm
              corpora={corpora}
              activeCorpusId={activeCorpusId}
              onAnalysisStarted={handleAnalysisStarted}
            />

            {activeAnalysisId ? (
              activeAnalysis ? (
                <>
                  <div className="card border-l-4 border-navy-700">
                    <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                      Feature under analysis
                    </p>
                    <p className="mt-1 text-sm text-navy-900">
                      {activeAnalysis.feature_description}
                    </p>
                    <p className="mt-2 flex flex-wrap gap-1">
                      {activeAnalysis.jurisdictions.map((j) => (
                        <span
                          key={j}
                          className="rounded-full bg-navy-100 px-2 py-0.5 text-xs text-navy-800"
                        >
                          {j}
                        </span>
                      ))}
                    </p>
                  </div>
                  {activeAnalysis.status === 'processing' && (
                    <p role="status" className="flex items-center gap-2 text-sm text-navy-700">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      Analysis is running on the server — results appear automatically.
                    </p>
                  )}
                  <ResultsPanel
                    analysis={activeAnalysis}
                    amendments={amendments}
                    onChanged={() => {
                      void refreshAnalyses();
                      void refreshAmendments(activeAnalysisId);
                    }}
                  />
                </>
              ) : (
                <div className="card flex items-center gap-2 text-sm text-navy-600">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Loading analysis…
                </div>
              )
            ) : (
              <div className="card text-sm text-navy-600">
                Run an analysis to see the conflict matrix, architecture, and
                amendment re-evaluation here.
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-8 sm:px-6">
        <p className="text-xs text-navy-500">
          LexForge · evidence-backed regulatory conflict analysis · every citation
          is verbatim from the uploaded corpus.
        </p>
      </footer>
    </div>
  );
}
