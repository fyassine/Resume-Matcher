/**
 * Parse a language entry into a display name and optional proficiency.
 *
 * Entries are stored as flat strings where proficiency is embedded in
 * parentheses, e.g. "German (Fluent - C1)". When no parentheses are present the
 * whole string is treated as the name.
 */
export interface ParsedLanguage {
  name: string;
  proficiency: string;
}

export function parseLanguage(entry: string): ParsedLanguage {
  const open = entry.indexOf('(');
  if (open === -1) {
    return { name: entry.trim(), proficiency: '' };
  }
  const name = entry.slice(0, open).trim();
  const proficiency = entry
    .slice(open + 1)
    .replace(/\)\s*$/, '')
    .trim();
  // Guard against a stray leading "(" with no name.
  if (!name) {
    return { name: entry.trim(), proficiency: '' };
  }
  return { name, proficiency };
}
