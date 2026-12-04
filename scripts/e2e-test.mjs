import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

const env = fs.readFileSync('.env', 'utf8');
const URL = env.match(/VITE_SUPABASE_URL=(.*)/)[1].trim();
const ANON = env.match(/VITE_SUPABASE_ANON_KEY=(.*)/)[1].trim();
const sb = createClient(URL, ANON);

function log(step, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${step}${extra ? ' | ' + extra : ''}`);
}

const { data: corpus, error: corpusErr } = await sb
  .from('corpora')
  .insert({ name: 'TEST corpus - delete after run' })
  .select('id')
  .single();
log('create corpus', !corpusErr, corpusErr?.message);

const files = {
  'eu-gdpr-extract.txt': fs.readFileSync('/tmp/lexforge-test/eu.txt', 'utf8'),
  'us-act-extract.txt': fs.readFileSync('/tmp/lexforge-test/us.txt', 'utf8'),
};

// Mimic the frontend: extract clauses client-side, insert into clauses table.
for (const [filename, content] of Object.entries(files)) {
  const { data: doc, error: docErr } = await sb
    .from('documents')
    .insert({ corpus_id: corpus.id, filename, content })
    .select('id')
    .single();
  log(`upload ${filename}`, !docErr, docErr?.message);

  // simplified inline clause extraction matching the heading pattern
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const clauses = [];
  let cur = null;
  for (const line of lines) {
    if (/^(article|section)\s+\S+.*$/i.test(line) && line.length <= 120) {
      if (cur) clauses.push(cur);
      cur = { citation: line.slice(0, 120), lines: [line] };
    } else if (cur) cur.lines.push(line);
  }
  if (cur) clauses.push(cur);
  const rows = clauses.map((c, i) => ({
    corpus_id: corpus.id,
    document_id: doc.id,
    citation: c.citation,
    text: c.lines.join(' ').replace(/\s+/g, ' ').trim(),
    position: i,
  }));
  const { error: clErr } = await sb.from('clauses').insert(rows);
  log(`extract clauses ${filename}`, !clErr, clErr?.message + ` (${rows.length} rows)`);
}

const { data: analysis, error: aErr } = await sb
  .from('analyses')
  .insert({
    corpus_id: corpus.id,
    feature_description:
      'A cross-border behavioural analytics dashboard where EU and US admins view end-user interaction data, with a 90-day retention window after which all records are permanently deleted, and an optional user-initiated account deletion flow.',
    jurisdictions: ['European Union (GDPR)', 'United States (federal)'],
    status: 'pending',
  })
  .select('id')
  .single();
log('create analysis', !aErr, aErr?.message);

console.log('calling edge function (analyze)...');
const res = await fetch(`${URL}/functions/v1/gemini-analyze`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ANON}` },
  body: JSON.stringify({ mode: 'analyze', analysisId: analysis.id }),
});
const body = await res.json();
log('edge function analyze', res.ok && body.ok, res.ok ? '' : JSON.stringify(body).slice(0, 200));

const { data: a2 } = await sb.from('analyses').select('status, result').eq('id', analysis.id).single();
log('analysis status complete', a2?.status === 'complete', `status=${a2?.status}`);
const result = a2?.result;
log('retrieved clauses present', (result?.retrieved?.length ?? 0) > 0, `${result?.retrieved?.length} retrieved`);
log('conflicts found', (result?.conflicts?.length ?? 0) > 0, `${result?.conflicts?.length} conflicts`);
log('architecture generated', !!result?.architecture);

// verify every retrieved clause_id + verbatim text matches the actual corpus rows
const { data: clauseRows } = await sb
  .from('clauses')
  .select('id, citation, text')
  .eq('corpus_id', corpus.id);
const byId = new Map((clauseRows ?? []).map((c) => [c.id, c]));
let allValid = true;
for (const r of result?.retrieved ?? []) {
  const row = byId.get(r.clause_id);
  if (!row || row.text !== r.verbatim || row.citation !== r.citation) {
    allValid = false;
    console.log('  MISMATCH:', r.clause_id, row ? 'text differs' : 'missing row');
  }
}
log('every citation resolves to a real corpus clause with verbatim text', allValid);

if ((result?.conflicts?.length ?? 0) > 0) {
  const { data: am, error: amErr } = await sb
    .from('amendments')
    .insert({
      analysis_id: analysis.id,
      description:
        'Simulated amendment: The US records retention requirement in Section 5(c) is reduced from 5 years to 90 days, aligning it with the EU data minimisation principle.',
    })
    .select('id')
    .single();
  log('create amendment', !amErr, amErr?.message);

  console.log('calling edge function (amendment)...');
  const amRes = await fetch(`${URL}/functions/v1/gemini-analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ANON}` },
    body: JSON.stringify({ mode: 'amendment', amendmentId: am.id }),
  });
  const amBody = await amRes.json();
  log('edge function amendment', amRes.ok && amBody.ok, amRes.ok ? '' : JSON.stringify(amBody).slice(0, 200));

  const { data: am2 } = await sb.from('amendments').select('reevaluation').eq('id', am.id).single();
  log('reevaluation stored', !!am2?.reevaluation);
  if (am2?.reevaluation) {
    console.log('  affected conflicts:', am2.reevaluation.affected_conflicts.length);
    console.log('  evidence gaps:', am2.reevaluation.evidence_gaps.length);
    for (const a of am2.reevaluation.affected_conflicts) {
      console.log(`  - [${a.resolution}] ${a.original_conflict_summary.slice(0, 100)}`);
    }
  }
}

console.log('\n--- sample of result ---');
console.log(JSON.stringify(result, null, 2).slice(0, 2500));
console.log('\ncorpus id for cleanup:', corpus.id);
