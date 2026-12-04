export interface CorpusRow {
  id: string;
  name: string;
  created_at: string;
}

export interface DocumentRow {
  id: string;
  corpus_id: string;
  filename: string;
  created_at: string;
}

export interface ClauseRow {
  id: string;
  document_id: string;
  corpus_id: string;
  citation: string;
  text: string;
  position: number;
  documents: { filename: string }[] | null;
}

export interface RetrievedClause {
  clause_id: string;
  citation: string;
  document: string;
  verbatim: string;
  relevance: string;
}

export type Severity = 'high' | 'medium' | 'low';

export interface Conflict {
  jurisdiction_a: string;
  jurisdiction_b: string;
  clause_a_id: string;
  clause_b_id: string;
  clause_a_citation: string;
  clause_b_citation: string;
  obligation_a: string;
  obligation_b: string;
  conflict_explanation: string;
  severity: Severity;
}

export interface TraceabilityEntry {
  claim: string;
  clause_id: string;
  citation: string;
}

export interface ArchitectureSpec {
  architecture: string;
  policy_specification: string;
  traceability: TraceabilityEntry[];
}

export interface AnalysisResult {
  retrieved: RetrievedClause[];
  conflicts: Conflict[];
  architecture: ArchitectureSpec | null;
  insufficient_evidence: boolean;
  message?: string;
}

export type Resolution = 'resolved' | 'still_conflicting' | 'new_conflict';

export interface AffectedConflict {
  original_conflict_summary: string;
  resolution: Resolution;
  explanation: string;
  clause_ids: string[];
}

export interface Reevaluation {
  affected_conflicts: AffectedConflict[];
  evidence_gaps: string[];
}

export interface AnalysisRow {
  id: string;
  corpus_id: string | null;
  feature_description: string;
  jurisdictions: string[];
  status: string;
  result: AnalysisResult | null;
  error: string | null;
  created_at: string;
}

export interface AmendmentRow {
  id: string;
  analysis_id: string;
  description: string;
  reevaluation: Reevaluation | null;
  created_at: string;
}

export type StageName = 'retrieval' | 'conflict' | 'architecture' | 'complete';

export const STAGE_LABELS: Record<StageName, string> = {
  retrieval: 'Stage 1 of 4 — Regulatory Retrieval: selecting applicable statutory clauses',
  conflict: 'Stage 2 of 4 — Conflict Analysis: identifying contradictory obligations',
  architecture: 'Stage 3 of 4 — Architecture Generation: designing compliant workarounds',
  complete: 'Stage 4 of 4 — Verification: checking every citation against the corpus',
};
