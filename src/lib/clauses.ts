export interface ExtractedClause {
  citation: string;
  text: string;
}

const HEADING_PATTERN =
  /^(?:article|section|clause|chapter|part|§|art\.?|sec\.?)\s+([0-9]+(?:\.[0-9]+)*|[ivxlcIVXLC]+|[A-Z])\b.*$|^\d+(?:\.\d+)*[.)]?\s+\S.*/;

/**
 * Splits an uploaded regulatory document into clause-sized units.
 * Prefers statutory headings (Article / Section / numbered paragraphs);
 * falls back to sentence-grouped chunks so every stored clause stays
 * small enough for focused retrieval.
 */
export function extractClauses(content: string): ExtractedClause[] {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const groups: { citation: string; lines: string[] }[] = [];
  let current: { citation: string; lines: string[] } | null = null;
  let foundHeadings = false;

  for (const line of lines) {
    if (isHeading(line)) {
      foundHeadings = true;
      if (current) groups.push(current);
      current = { citation: line.slice(0, 120), lines: [line] };
    } else if (current) {
      current.lines.push(line);
    } else {
      current = { citation: 'Preamble', lines: [line] };
    }
  }
  if (current) groups.push(current);

  const merged: { citation: string; text: string }[] = [];
  for (const group of groups) {
    const text = group.lines.join(' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const last = merged[merged.length - 1];
    if (last && text.length < 60) {
      last.text = `${last.text} ${text}`.trim();
    } else {
      merged.push({ citation: foundHeadings ? group.citation : '', text });
    }
  }

  if (!foundHeadings) {
    return chunkBySentences(content);
  }

  return merged
    .filter((c) => c.text.length >= 40)
    .map((c) => ({ citation: c.citation || 'Unlabelled clause', text: c.text }));
}

function isHeading(line: string): boolean {
  if (line.length > 120) return false;
  return HEADING_PATTERN.test(line);
}

function chunkBySentences(content: string): ExtractedClause[] {
  const sentences = content.match(/[^.!?]+[.!?]+["')\]]*(\s|$)|[^.!?]+$/g) ?? [];
  const chunks: ExtractedClause[] = [];
  let buffer = '';
  let index = 1;

  const push = () => {
    const text = buffer.replace(/\s+/g, ' ').trim();
    if (text.length >= 40) {
      chunks.push({ citation: `Paragraph ${index}`, text });
      index += 1;
    }
    buffer = '';
  };

  for (const sentence of sentences) {
    buffer += sentence;
    if (buffer.length >= 600) push();
  }
  push();

  return chunks;
}
