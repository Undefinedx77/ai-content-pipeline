// Get one JSON object out of model text. Models wrap JSON in code fences, put prose before or
// after it, or return nothing usable. This finds the first balanced {...} that parses.

export class ModelOutputError extends Error {
  override readonly name = 'ModelOutputError';
}

/** End index (inclusive) of the balanced object starting at `start`, honoring strings and escapes; -1 if none. */
function balancedEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i += 1;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function extractJsonObject(text: unknown): Record<string, unknown> {
  const stripped = String(text ?? '').replace(/```(?:json)?/gi, '');
  for (let start = stripped.indexOf('{'); start !== -1; start = stripped.indexOf('{', start + 1)) {
    const end = balancedEnd(stripped, start);
    if (end === -1) break;
    try {
      const value: unknown = JSON.parse(stripped.slice(start, end + 1));
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // not valid JSON from here; try the next "{"
    }
  }
  throw new ModelOutputError('model response contained no JSON object');
}
