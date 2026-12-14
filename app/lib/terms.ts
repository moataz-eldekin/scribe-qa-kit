/**
 * Plain-code matching helpers: one key per fact subject (synonyms and brand names mapped, side words removed),
 * the numbers and how-often in a value, and whether two subjects are the same thing. No model.
 */
import terms from "@/config/terms.json";

const SAME = (terms as { same: Record<string, string[]> }).same;
const GENERIC = new Set((terms as { generic: string[] }).generic);

const ALIASES: Array<[string, string]> = Object.entries(SAME)
  .flatMap(([canon, list]) => list.map((a) => [a.toLowerCase(), canon] as [string, string]))
  .sort((a, b) => b[0].length - a[0].length);
const CANON = new Set(Object.keys(SAME));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "Left knee pain" -> "knee pain"; "HTN" -> "hypertension"; "Glucophage" -> "metformin". */
export function subjectKey(subject: string): string {
  let s = subject
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\b(left|right|bilateral|both|l|r)\b/g, " ")
    .replace(/\b(history of|h\/o|hx of|known|chronic|mild|moderate|severe|intermittent|worsening|new|current|ongoing)\b/g, " ")
    .replace(/[^a-z0-9/' -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const whole = ALIASES.find(([a]) => a === s);
  if (whole) return whole[1];
  if (CANON.has(s)) return s;
  for (const [alias, canon] of ALIASES) {
    if (s.includes(canon)) continue;
    const re = new RegExp(`(^|\\s)${esc(alias)}(?=\\s|$)`);
    if (re.test(s)) s = s.replace(re, `$1${canon}`);
  }
  return s.replace(/\s+/g, " ").trim();
}

/** A rough word stem, the same on both sides: "wheezes", "wheezing", "wheezy" -> "wheez"; "stools" -> "stool". */
function stem(w: string): string {
  if (w.length <= 4) return w;
  for (const end of ["ings", "ing", "es", "s", "y", "e"]) if (w.endsWith(end) && w.length - end.length >= 4) return w.slice(0, -end.length);
  return w;
}

function tokens(key: string): string[] {
  return key.split(/[\s/-]+/).filter((w) => w && !GENERIC.has(w)).map(stem);
}

const stemmed = (key: string) => ` ${key.split(/[\s/-]+/).filter(Boolean).map(stem).join(" ")} `;

/** `outer` names `inner` in full, as whole (stemmed) words: "knee pain" contains "pain", "left knee pain" contains "knee pain". */
export function containsSubject(outer: string, inner: string): boolean {
  return !!outer && !!inner && stemmed(outer).includes(stemmed(inner)) && tokens(inner).length > 0;
}

/** Two subjects are the same thing: same key, one inside the other as whole words, or most of their specific words shared. */
export function sameSubject(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (containsSubject(a, b) || containsSubject(b, a)) return true;
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return false;
  const shared = ta.filter((w) => tb.includes(w)).length;
  return shared / Math.min(ta.length, tb.length) >= 0.6 && shared > 0;
}

const FREQ: Array<[RegExp, string]> = [
  [/\b(prn|as needed|when needed|if needed)\b/, "as needed"],
  [/\b(qid|(four|4) times (a |per |each )?day|(four|4) times daily|every 6 hours|q6h?)\b/, "4/day"],
  [/\b(tid|(three|3) times (a |per |each )?day|(three|3) times daily|every 8 hours|q8h?)\b/, "3/day"],
  [/\b(bid|b\.i\.d\.?|twice (a |per |each )?day|twice daily|(two|2) times (a |per |each )?day|(two|2) times daily|every 12 hours|q12h?|morning and (night|evening))\b/, "2/day"],
  [/\b(weekly|once (a|per|each) week|every week|1 time (a|per) week)\b/, "1/week"],
  [/\b(monthly|once (a|per|each) month|every month)\b/, "1/month"],
  [/\b(qd|q\.d\.|daily|once (a|per|each) day|once daily|every day|each day|a day|per day|nightly|at bedtime|qhs|every (morning|night|evening)|in the (morning|evening)|at night)\b/, "1/day"],
];

/** How often, normalized, or null. */
export function frequency(value: string | null): string | null {
  if (!value) return null;
  const v = value.toLowerCase();
  for (const [re, f] of FREQ) if (re.test(v)) return f;
  return null;
}

/** The numbers in a value, after the how-often words are removed ("20 mg twice a day" -> [20]; "142/88" -> [142, 88]). */
export function numbersIn(value: string | null): number[] {
  if (!value) return [];
  let v = value.toLowerCase().replace(/,(?=\d{3}\b)/g, "");
  for (const [re] of FREQ) v = v.replace(new RegExp(re.source, "g"), " ");
  v = v.replace(/\b(\d+)\s*(st|nd|rd|th)\b/g, "$1");
  return [...v.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter((n) => Number.isFinite(n));
}

/** Every number in `a` is also in `b`. */
export function numbersWithin(a: number[], b: number[]): boolean {
  return a.every((n) => b.includes(n));
}
