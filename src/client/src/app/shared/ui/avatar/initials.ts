/** The first letter of the first and last word, upper-cased; by code point, so nothing is split. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const ends = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return ends.map((w) => Array.from(w)[0]!.toUpperCase()).join('');
}
