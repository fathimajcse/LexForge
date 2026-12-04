/*
# Allow uploading clients to store extracted clauses

1. Plain-English explanation
The frontend uploads regulatory documents and stores the statutory clauses
extracted from them. The `clauses` table previously had no INSERT policy,
so every upload failed with a row-level-security error. This migration adds
an INSERT policy matching the app's single-tenant, no-sign-in model (the
same model used by the other LexForge tables).

2. Tables modified
- `clauses`: add INSERT policy for `anon` and `authenticated`.
  No other tables or columns change. No data is touched.

3. Security
- RLS remains enabled. The new policy only permits INSERT (no UPDATE, no
  DELETE) because clauses are write-once on upload and removed only via
  cascade when their document is deleted.
*/

DROP POLICY IF EXISTS "clauses_insert" ON clauses;

CREATE POLICY "clauses_insert" ON clauses
FOR INSERT
TO anon, authenticated
WITH CHECK (true);
