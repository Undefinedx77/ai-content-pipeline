/** Trim a value to a string; non-strings become ''. (From the reference pack's shared.mjs.) */
export function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
