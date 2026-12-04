import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey",
};

const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";

type ClauseRow = {
  id: string;
  citation: string;
  text: string;
  documents: { filename: string } | null;
};

type RetrievedClause = {
  clause_id: string;
  citation: string;
  document: string;
  verbatim: string;
  relevance: string;
};

type Conflict = {
  jurisdiction_a: string;
  jurisdiction_b: string;
  clause_a_id: string;
  clause_b_id: string;
  clause_a_citation: string;
  clause_b_citation: string;
  obligation_a: string;
  obligation_b: string;
  conflict_explanation: string;
  severity: "high" | "medium" | "low";
};

type ArchitectureSpec = {
  architecture: string;
  policy_specification: string;
  traceability: { claim: string; clause_id: string; citation: string }[];
};

type Reevaluation = {
  affected_conflicts: {
    original_conflict_summary: string;
    resolution: "resolved" | "still_conflicting" | "new_conflict";
    explanation: string;
    clause_ids: string[];
  }[];
  evidence_gaps: string[];
};

function jsonError(message: string, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function parseJson(text: string): unknown {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

async function callGemini(
  apiKey: string,
  prompt: string,
): Promise<unknown> {
  const res = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    throw new Error("Unexpected Gemini response shape.");
  }
  const text = parts
    .map((p: { text?: string }) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("Gemini returned an empty response.");
  return parseJson(text);
}

function clauseContext(clauses: ClauseRow[]): string {
  return clauses
    .map(
      (c) =>
        `[CLAUSE_ID: ${c.id}]\nSOURCE: ${c.documents?.filename ?? "unknown"}\nCITATION: ${c.citation}\nVERBATIM TEXT: """${c.text}"""`,
    )
    .join("\n\n---\n\n");
}

function clauseLookup(clauses: ClauseRow[], id: string): ClauseRow | undefined {
  return clauses.find((c) => c.id === id);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonError("Method not allowed.", 405);
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );

    const body = await req.json();
    const mode: string = body?.mode;

    if (mode === "analyze") {
      const analysisId: string = body.analysisId;
      if (!analysisId) return jsonError("analysisId is required.");

      const { data: analysis, error: aErr } = await supabase
        .from("analyses")
        .select("id, corpus_id, feature_description, jurisdictions, status")
        .eq("id", analysisId)
        .maybeSingle();
      if (aErr) return jsonError(aErr.message, 500);
      if (!analysis) return jsonError("Analysis not found.", 404);
      if (!analysis.corpus_id)
        return jsonError("Analysis has no corpus attached.");
      if (
        analysis.status === "processing" ||
        analysis.status === "complete"
      ) {
        return jsonError(
          "This analysis is already processing or complete.",
          409,
        );
      }

      const { data: clauseRows, error: cErr } = await supabase
        .from("clauses")
        .select("id, citation, text, documents(filename)")
        .eq("corpus_id", analysis.corpus_id)
        .order("position", { ascending: true });
      if (cErr) return jsonError(cErr.message, 500);

      const clauses = (clauseRows ?? []) as ClauseRow[];
      if (clauses.length === 0) {
        await supabase
          .from("analyses")
          .update({ status: "error", error: "The corpus contains no extracted clauses." })
          .eq("id", analysisId);
        return jsonError("The corpus contains no extracted clauses.", 400);
      }

      const apiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
      if (!apiKey) {
        await supabase
          .from("analyses")
          .update({ status: "error", error: "AI service is not configured." })
          .eq("id", analysisId);
        return jsonError("AI service is not configured.", 500);
      }

      await supabase
        .from("analyses")
        .update({ status: "processing", error: null })
        .eq("id", analysisId);

      try {
        const context = clauseContext(clauses);
        const jurisdictions = (analysis.jurisdictions ?? []) as string[];

        // Stage 1: Regulatory Retrieval
        const retrievalPrompt = `You are a regulatory compliance analyst. Below is a corpus of statutory clauses, each with a CLAUSE_ID, SOURCE, CITATION, and VERBATIM TEXT.

PRODUCT FEATURE UNDER REVIEW:
${analysis.feature_description}

JURISDICTIONS IN SCOPE: ${jurisdictions.join(", ") || "all represented in the corpus"}

TASK: Select ONLY the clauses that impose obligations on this feature in the listed jurisdictions. Rules:
- Only choose clauses from the corpus. Never invent clause ids, citations, or text.
- The "verbatim" field MUST be an exact copy of the clause's VERBATIM TEXT, character for character.
- If the corpus does not contain relevant law for a jurisdiction, do not guess. Leave it out.

Return JSON only:
{"retrieved": [{"clause_id": "...", "citation": "...", "document": "...", "verbatim": "...", "relevance": "one sentence on why it applies"}]}

CORPUS:
${context}`;

        const retrieval = (await callGemini(apiKey, retrievalPrompt)) as {
          retrieved?: RetrievedClause[];
        };
        const retrieved = Array.isArray(retrieval?.retrieved)
          ? retrieval.retrieved
          : [];

        // Verify citations resolve to real clauses; normalize verbatim text.
        const validRetrieved = retrieved.filter((r) => {
          const row = clauseLookup(clauses, r.clause_id);
          if (!row) return false;
          r.citation = row.citation;
          r.document = row.documents?.filename ?? "unknown";
          r.verbatim = row.text;
          return true;
        });

        if (validRetrieved.length === 0) {
          const result = {
            retrieved: [],
            conflicts: [],
            insufficient_evidence: true,
            message: "Insufficient evidence in provided corpus.",
          } satisfies Record<string, unknown>;
          await supabase
            .from("analyses")
            .update({ status: "complete", result })
            .eq("id", analysisId);
          return new Response(JSON.stringify({ ok: true, result }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Stage 2: Conflict Analysis
        const retrievedContext = validRetrieved
          .map(
            (r) =>
              `[CLAUSE_ID: ${r.clause_id}] ${r.citation} (${r.document})\nVERBATIM: """${r.verbatim}"""\nAPPLIES BECAUSE: ${r.relevance}`,
          )
          .join("\n\n");

        const conflictPrompt = `You are a cross-jurisdictional legal conflict analyst. A product feature is subject to the following statutory clauses (retrieved from a verified corpus).

FEATURE: ${analysis.feature_description}
JURISDICTIONS: ${jurisdictions.join(", ") || "all represented"}

RETRIEVED CLAUSES:
${retrievedContext}

TASK: Identify pairs of clauses whose obligations conflict, overlap contradictorily, or cannot be satisfied simultaneously for this feature. Rules:
- Reference clauses ONLY by their CLAUSE_ID above. Never invent ids.
- obligation_a / obligation_b must summarize, in your own words, the mandatory duty - but the duty must exist in the verbatim text shown. Never strengthen, weaken, or omit a mandatory statutory right (e.g. data erasure rights, breach notification deadlines).
- If two clauses do not conflict, do not list them.
- If there are no conflicts, return an empty conflicts array.

Return JSON only:
{"conflicts": [{"jurisdiction_a": "...", "jurisdiction_b": "...", "clause_a_id": "...", "clause_b_id": "...", "obligation_a": "...", "obligation_b": "...", "conflict_explanation": "...", "severity": "high"|"medium"|"low"}]}`;

        const conflictOut = (await callGemini(apiKey, conflictPrompt)) as {
          conflicts?: Conflict[];
        };
        const conflicts = (Array.isArray(conflictOut?.conflicts)
          ? conflictOut.conflicts
          : []
        ).filter(
          (c) =>
            clauseLookup(clauses, c.clause_a_id) !== undefined &&
            clauseLookup(clauses, c.clause_b_id) !== undefined,
        );

        let architecture: ArchitectureSpec | null = null;
        if (conflicts.length > 0) {
          // Stage 3: Architecture Generation
          const conflictContext = conflicts
            .map(
              (c, i) =>
                `CONFLICT ${i + 1} (${c.severity}): ${c.jurisdiction_a} ${c.clause_a_id} vs ${c.jurisdiction_b} ${c.clause_b_id}\nObligation A: ${c.obligation_a}\nObligation B: ${c.obligation_b}\nWhy they conflict: ${c.conflict_explanation}`,
            )
            .join("\n\n");

          const archPrompt = `You are a compliance architect. For the product feature and conflicts below, design a technical architecture and a policy specification that satisfies every obligation simultaneously (legally defensible workarounds such as geo-fencing, data residency partitioning, per-jurisdiction feature flags, role-based consent routing).

FEATURE: ${analysis.feature_description}
JURISDICTIONS: ${jurisdictions.join(", ") || "all represented"}

CONFLICTS:
${conflictContext}

SOURCE CLAUSES (verbatim, for grounding):
${retrievedContext}

RULES:
- Never propose workarounds that weaken, remove, delay, or condition a mandatory statutory right (erasure rights, breach notification deadlines, etc.). If obligations truly cannot be simultaneously met for a jurisdiction, say the feature must not launch there.
- Every claim in "traceability" must cite a real CLAUSE_ID from above.
- Write architecture and policy_specification as clear markdown.

Return JSON only:
{"architecture": "markdown string", "policy_specification": "markdown string", "traceability": [{"claim": "...", "clause_id": "...", "citation": "..."}]}`;

          const archOut = (await callGemini(apiKey, archPrompt)) as ArchitectureSpec;
          architecture = {
            architecture: String(archOut?.architecture ?? ""),
            policy_specification: String(archOut?.policy_specification ?? ""),
            traceability: (Array.isArray(archOut?.traceability)
              ? archOut.traceability
              : []
            ).filter((t) => clauseLookup(clauses, t.clause_id) !== undefined),
          };
        }

        const result = {
          retrieved: validRetrieved,
          conflicts,
          architecture,
          insufficient_evidence: false,
        };
        await supabase
          .from("analyses")
          .update({ status: "complete", result })
          .eq("id", analysisId);
        return new Response(JSON.stringify({ ok: true, result }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Analysis failed.";
        await supabase
          .from("analyses")
          .update({ status: "error", error: message })
          .eq("id", analysisId);
        return jsonError(message, 500);
      }
    }

    if (mode === "amendment") {
      const amendmentId: string = body.amendmentId;
      if (!amendmentId) return jsonError("amendmentId is required.");

      const { data: amendment, error: amErr } = await supabase
        .from("amendments")
        .select("id, analysis_id, description, reevaluation")
        .eq("id", amendmentId)
        .maybeSingle();
      if (amErr) return jsonError(amErr.message, 500);
      if (!amendment) return jsonError("Amendment not found.", 404);
      if (amendment.reevaluation) {
        return new Response(
          JSON.stringify({ ok: true, reevaluation: amendment.reevaluation }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const { data: analysis } = await supabase
        .from("analyses")
        .select("id, corpus_id, feature_description, jurisdictions, result")
        .eq("id", amendment.analysis_id)
        .maybeSingle();
      if (!analysis?.result) return jsonError("Analysis has no result yet.", 400);

      const result = analysis.result as {
        retrieved?: RetrievedClause[];
        conflicts?: Conflict[];
      };
      const retrieved = result.retrieved ?? [];
      const conflicts = result.conflicts ?? [];
      if (retrieved.length === 0) {
        return jsonError(
          "The original analysis found insufficient evidence; there is nothing to re-evaluate.",
          400,
        );
      }

      const apiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
      if (!apiKey) return jsonError("AI service is not configured.", 500);

      const amendmentPrompt = `You are a regulatory change analyst. A simulated amendment has been enacted. Re-evaluate the previously identified conflicts for the product feature.

FEATURE: ${analysis.feature_description}
JURISDICTIONS: ${((analysis.jurisdictions ?? []) as string[]).join(", ") || "all represented"}

SIMULATED AMENDMENT:
"""${amendment.description}"""

PREVIOUSLY RETRIEVED CLAUSES (verbatim, from the verified corpus):
${retrieved.map((r) => `[CLAUSE_ID: ${r.clause_id}] ${r.citation} (${r.document})\nVERBATIM: """${r.verbatim}"""`).join("\n\n")}

PREVIOUS CONFLICTS:
${conflicts.map((c, i) => `${i + 1}. ${c.jurisdiction_a} vs ${c.jurisdiction_b}: ${c.obligation_a} <=> ${c.obligation_b} (${c.conflict_explanation})`).join("\n") || "None."}

RULES:
- Reference clauses ONLY by CLAUSE_ID. Never invent ids or citations.
- Do not assume the amendment changes a clause unless its text says so.
- Never weaken or omit mandatory statutory rights (erasure, breach notification deadlines).
- List in evidence_gaps anything the amendment raises that the corpus cannot answer.

Return JSON only:
{"affected_conflicts": [{"original_conflict_summary": "...", "resolution": "resolved"|"still_conflicting"|"new_conflict", "explanation": "...", "clause_ids": ["..."]}], "evidence_gaps": ["..."]}`;

      const out = (await callGemini(apiKey, amendmentPrompt)) as Reevaluation;
      const reevaluation: Reevaluation = {
        affected_conflicts: (Array.isArray(out?.affected_conflicts)
          ? out.affected_conflicts
          : []
        ).filter(
          (a) =>
            Array.isArray(a.clause_ids) &&
            a.clause_ids.every((id) => clauseLookup(clauses, id) !== undefined),
        ),
        evidence_gaps: Array.isArray(out?.evidence_gaps)
          ? out.evidence_gaps.map(String)
          : [],
      };

      await supabase
        .from("amendments")
        .update({ reevaluation })
        .eq("id", amendmentId);

      return new Response(JSON.stringify({ ok: true, reevaluation }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return jsonError("Unknown mode.");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return jsonError(message, 500);
  }
});
