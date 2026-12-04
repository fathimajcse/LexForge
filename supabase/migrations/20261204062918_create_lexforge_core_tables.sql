/*
# Create LexForge core tables (single-tenant, no sign-in)

1. Purpose
LexForge stores uploaded regulatory corpora, the statutory clauses extracted
from them, product-feature analysis runs, and simulated amendment
re-evaluations. Every AI-produced legal claim references clause ids in this
database so citations stay verifiable.

2. New Tables
- `corpora`: a named collection of uploaded regulatory documents.
  - `id` (uuid, primary key)
  - `name` (text, not null)
  - `created_at` (timestamp, default now)
- `documents`: one uploaded plain-text regulatory document.
  - `id` (uuid, primary key)
  - `corpus_id` (uuid, not null, references corpora, cascade delete)
  - `filename` (text, not null)
  - `content` (text, not null) - full uploaded text, kept for traceability
  - `created_at` (timestamp, default now)
- `clauses`: extracted statutory clauses (paragraph-level) with citation labels.
  - `id` (uuid, primary key)
  - `document_id` (uuid, not null, references documents, cascade delete)
  - `corpus_id` (uuid, not null, references corpora, cascade delete)
  - `citation` (text, not null) - e.g. "Article 17" or "Section 5(1)"
  - `text` (text, not null) - verbatim statutory wording from the upload
  - `position` (integer, not null) - order of the clause inside the document
  - `created_at` (timestamp, default now)
- `analyses`: one product-feature analysis run.
  - `id` (uuid, primary key)
  - `corpus_id` (uuid, references corpora, on delete set null)
  - `feature_description` (text, not null)
  - `jurisdictions` (jsonb, not null, default [])
  - `status` (text, not null, default 'retrieving')
  - `result` (jsonb) - retrieval selection, conflict matrix, architecture
  - `error` (text)
  - `created_at` (timestamp, default now)
- `amendments`: simulated regulatory amendments injected into an analysis.
  - `id` (uuid, primary key)
  - `analysis_id` (uuid, not null, references analyses, cascade delete)
  - `description` (text, not null) - the simulated amendment text
  - `reevaluation` (jsonb) - re-evaluated conflicts and evidence gaps
  - `created_at` (timestamp, default now)

3. Indexes
- `documents.corpus_id`, `clauses.corpus_id`, `clauses.document_id`,
  `analyses.corpus_id`, `amendments.analysis_id` for fast joins.

4. Security
- RLS enabled on all five tables.
- This app has no sign-in screen (single-tenant workflow tool), so policies
  allow `anon` and `authenticated` with `USING (true)` / `WITH CHECK (true)`.
  This is intentional shared access for this workflow, documented here.
- `service_role` (used by the gemini-analyze edge function) gets
  SELECT/INSERT/UPDATE grants on analyses and amendments only.
- Minimal column grants are not required here; all columns of these tables
  are workflow data, but DELETE is not granted on analyses or amendments
  except through cascade from corpora/documents (which are owner-managed
  in-app) - anon/authenticated get delete on corpora/documents only.
*/

CREATE TABLE IF NOT EXISTS corpora (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  corpus_id uuid NOT NULL REFERENCES corpora(id) ON DELETE CASCADE,
  filename text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS clauses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  corpus_id uuid NOT NULL REFERENCES corpora(id) ON DELETE CASCADE,
  citation text NOT NULL,
  text text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  corpus_id uuid REFERENCES corpora(id) ON DELETE SET NULL,
  feature_description text NOT NULL,
  jurisdictions jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'retrieving',
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS amendments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_id uuid NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  description text NOT NULL,
  reevaluation jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_corpus ON documents(corpus_id);
CREATE INDEX IF NOT EXISTS idx_clauses_corpus ON clauses(corpus_id);
CREATE INDEX IF NOT EXISTS idx_clauses_document ON clauses(document_id);
CREATE INDEX IF NOT EXISTS idx_analyses_corpus ON analyses(corpus_id);
CREATE INDEX IF NOT EXISTS idx_amendments_analysis ON amendments(analysis_id);

ALTER TABLE corpora ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE clauses ENABLE ROW LEVEL SECURITY;
ALTER TABLE analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE amendments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON corpora TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON documents TO anon, authenticated;
GRANT SELECT ON clauses TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON analyses TO anon, authenticated;
GRANT SELECT, INSERT ON amendments TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON analyses TO service_role;
GRANT SELECT, INSERT, UPDATE ON amendments TO service_role;
GRANT SELECT ON corpora, documents, clauses TO service_role;

DROP POLICY IF EXISTS "corpora_select" ON corpora;
DROP POLICY IF EXISTS "corpora_insert" ON corpora;
DROP POLICY IF EXISTS "corpora_update" ON corpora;
DROP POLICY IF EXISTS "corpora_delete" ON corpora;
DROP POLICY IF EXISTS "documents_select" ON documents;
DROP POLICY IF EXISTS "documents_insert" ON documents;
DROP POLICY IF EXISTS "documents_update" ON documents;
DROP POLICY IF EXISTS "documents_delete" ON documents;
DROP POLICY IF EXISTS "clauses_select" ON clauses;
DROP POLICY IF EXISTS "clauses_insert" ON clauses;
DROP POLICY IF EXISTS "clauses_update" ON clauses;
DROP POLICY IF EXISTS "clauses_delete" ON clauses;
DROP POLICY IF EXISTS "analyses_select" ON analyses;
DROP POLICY IF EXISTS "analyses_insert" ON analyses;
DROP POLICY IF EXISTS "analyses_update" ON analyses;
DROP POLICY IF EXISTS "analyses_delete" ON analyses;
DROP POLICY IF EXISTS "amendments_select" ON amendments;
DROP POLICY IF EXISTS "amendments_insert" ON amendments;
DROP POLICY IF EXISTS "amendments_update" ON amendments;
DROP POLICY IF EXISTS "amendments_delete" ON amendments;

CREATE POLICY "corpora_select" ON corpora FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "corpora_insert" ON corpora FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "corpora_delete" ON corpora FOR DELETE TO anon, authenticated USING (true);

CREATE POLICY "documents_select" ON documents FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "documents_insert" ON documents FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "documents_delete" ON documents FOR DELETE TO anon, authenticated USING (true);

CREATE POLICY "clauses_select" ON clauses FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "analyses_select" ON analyses FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "analyses_insert" ON analyses FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "analyses_update" ON analyses FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "amendments_select" ON amendments FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "amendments_insert" ON amendments FOR INSERT TO anon, authenticated WITH CHECK (true);
