import type { StageName } from './types';

export async function callGeminiAnalyze(
  payload: Record<string, string>,
): Promise<{ ok: true; result?: unknown; reevaluation?: unknown } | never> {
  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gemini-analyze`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body?.error) message = String(body.error);
    } catch {
      // keep the status-based message
    }
    throw new Error(message);
  }

  const body = await response.json();
  if (!body || body.ok !== true) {
    throw new Error('Unexpected response from the analysis service.');
  }
  return body;
}

export function stageFromStatus(status: string): StageName | null {
  if (status === 'processing') return 'retrieval';
  if (status === 'complete') return 'complete';
  return null;
}
