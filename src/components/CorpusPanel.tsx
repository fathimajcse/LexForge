import { useRef, useState } from 'react';
import { Upload, FileText, Loader2, Trash2, BookOpen } from 'lucide-react';
import { supabase, isBackendConfigured } from '@/lib/supabase';
import { extractClauses } from '@/lib/clauses';
import type { CorpusRow, DocumentRow, ClauseRow } from '@/lib/types';

interface Props {
  corpora: CorpusRow[];
  activeCorpusId: string | null;
  onCorpusChange: (id: string | null) => void;
  documents: DocumentRow[];
  clauseCount: number;
  onDataChanged: () => void;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;

export default function CorpusPanel({
  corpora,
  activeCorpusId,
  onCorpusChange,
  documents,
  clauseCount,
  onDataChanged,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    setError(null);
    setStatus(null);
    if (!files || files.length === 0) return;
    if (!isBackendConfigured) {
      setError('The app is not connected to its backend. Reload after the project is rebuilt.');
      return;
    }
    if (!activeCorpusId) {
      setError('Select or create a corpus first.');
      return;
    }
    setUploading(true);
    let lastError: string | null = null;

    for (const file of Array.from(files)) {
      try {
        if (file.size > MAX_FILE_BYTES) {
          lastError = `"${file.name}" is larger than 2 MB.`;
          continue;
        }
        const text = await file.text();
        if (!text.trim()) {
          lastError = `"${file.name}" appears to be empty or not plain text.`;
          continue;
        }
        const { data: doc, error: docErr } = await supabase
          .from('documents')
          .insert({ corpus_id: activeCorpusId, filename: file.name, content: text })
          .select('id')
          .single();
        if (docErr || !doc) throw new Error(docErr?.message ?? 'Upload failed');

        const clauses = extractClauses(text).map((c, i) => ({
          corpus_id: activeCorpusId,
          document_id: doc.id,
          citation: c.citation,
          text: c.text,
          position: i,
        }));
        if (clauses.length > 0) {
          const { error: clauseErr } = await supabase
            .from('clauses')
            .insert(clauses);
          if (clauseErr) throw new Error(clauseErr.message);
        }
        setStatus(
          `Uploaded "${file.name}" — ${clauses.length} clause${clauses.length === 1 ? '' : 's'} extracted.`,
        );
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Upload failed.';
      }
    }

    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (lastError) setError(lastError);
    onDataChanged();
  };

  const handleDeleteDocument = async (doc: DocumentRow) => {
    const { error: delErr } = await supabase
      .from('documents')
      .delete()
      .eq('id', doc.id);
    if (delErr) setError(delErr.message);
    onDataChanged();
  };

  const activeCorpus = corpora.find((c) => c.id === activeCorpusId);

  return (
    <section aria-labelledby="corpus-heading" className="card">
      <div className="flex items-center gap-2">
        <BookOpen className="h-5 w-5 text-navy-700" aria-hidden />
        <h2 id="corpus-heading" className="heading">
          1. Upload Corpus
        </h2>
      </div>

      {corpora.length > 0 && (
        <div className="mt-4">
          <label htmlFor="corpus-select" className="label">
            Active corpus
          </label>
          <select
            id="corpus-select"
            className="input mt-1"
            value={activeCorpusId ?? ''}
            onChange={(e) => onCorpusChange(e.target.value || null)}
          >
            <option value="">— select a corpus —</option>
            {corpora.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div
        className={
          activeCorpusId
            ? 'mt-4 rounded-lg border-2 border-dashed border-navy-300 bg-navy-50 p-6 text-center'
            : 'mt-4 rounded-lg border-2 border-dashed border-navy-200 bg-navy-50 p-6 text-center opacity-60'
        }
      >
        <Upload className="mx-auto h-8 w-8 text-navy-500" aria-hidden />
        <p className="mt-2 text-sm text-navy-800">
          Upload plain-text (.txt) regulatory documents
        </p>
        <p className="mt-1 text-xs text-navy-600">
          Statutes, regulations, directives — max 2 MB per file
        </p>
        <input
          ref={fileInputRef}
          id="file-input"
          type="file"
          accept=".txt,text/plain"
          multiple
          className="sr-only"
          onChange={(e) => handleFiles(e.target.files)}
          disabled={!activeCorpusId || uploading}
        />
        <button
          type="button"
          className="btn-primary mt-3"
          disabled={!activeCorpusId || uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Upload className="h-4 w-4" aria-hidden />
          )}
          {uploading ? 'Uploading…' : 'Choose files'}
        </button>
      </div>

      {status && (
        <p role="status" className="mt-3 text-sm text-green-700">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {activeCorpus && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-navy-900">
            Documents in “{activeCorpus.name}”
            <span className="ml-2 font-normal text-navy-600">
              {documents.length} document{documents.length === 1 ? '' : 's'} ·{' '}
              {clauseCount} extracted clause{clauseCount === 1 ? '' : 's'}
            </span>
          </h3>
          {documents.length === 0 ? (
            <p className="mt-2 text-sm text-navy-600">
              No documents yet. Upload at least one to enable analysis.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-navy-100">
              {documents.map((doc) => (
                <li key={doc.id} className="flex items-center gap-2 py-2">
                  <FileText className="h-4 w-4 shrink-0 text-navy-500" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm text-navy-900">
                    {doc.filename}
                  </span>
                  <button
                    type="button"
                    className="btn-ghost px-2 py-1 text-red-600 hover:bg-red-50"
                    onClick={() => handleDeleteDocument(doc)}
                    aria-label={`Delete ${doc.filename}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <input type="hidden" data-clause-count={clauseCount} />
      {import.meta.env.DEV && null}
      <ClausePreview corpusId={activeCorpusId} />
    </section>
  );
}

function ClausePreview({ corpusId }: { corpusId: string | null }) {
  const [open, setOpen] = useState(false);
  const [clauses, setClauses] = useState<ClauseRow[]>([]);
  const [loading, setLoading] = useState(false);

  const toggle = async () => {
    if (!corpusId) return;
    if (!open && clauses.length === 0) {
      setLoading(true);
      const { data } = await supabase
        .from('clauses')
        .select(
          'id, citation, text, position, document_id, corpus_id, documents(filename)',
        )
        .eq('corpus_id', corpusId)
        .order('position', { ascending: true })
        .limit(8);
      setClauses((data ?? []) as ClauseRow[]);
      setLoading(false);
    }
    setOpen(!open);
  };

  if (!corpusId) return null;
  return (
    <div className="mt-4">
      <button type="button" className="btn-ghost text-sm" onClick={toggle}>
        {open ? 'Hide' : 'Preview'} extracted clauses
      </button>
      {open &&
        (loading ? (
          <Loader2 className="mt-2 h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <ul className="mt-2 space-y-2">
            {clauses.map((c) => (
              <li key={c.id} className="rounded-md bg-navy-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-navy-700">
                  {c.citation} · {c.documents?.[0]?.filename}
                </p>
                <blockquote className="mt-1 border-l-2 border-navy-300 pl-2 text-sm text-navy-900">
                  “{c.text.length > 240 ? `${c.text.slice(0, 240)}…` : c.text}”
                </blockquote>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
