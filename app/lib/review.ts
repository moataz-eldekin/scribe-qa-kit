/**
 * Step 4: Sully M1 rechecks the flags plain code raised. For each flag it gets the note lines and turns involved
 * plus the few lines or turns most like them. Two kinds of flag need more: "nothing about X was said" can only be
 * cleared against the whole conversation, and "the note leaves out X" only against the whole note. So the whole
 * transcript (up to WHOLE_VISIT_CHARS) and the whole note (up to WHOLE_NOTE_CHARS) are printed once at the top
 * for those flags; a longer one gets the turns or lines most like the flag.
 *
 * For each flag M1 writes its reason first, then a verdict: real (the error stands) or not_real (the note is
 * right after all: said in other words, from the chart rather than the talk, or small talk). For a real
 * invented or conflict flag it may suggest a corrected note sentence.
 *
 * Plain code checks every answer (cited lines were shown, the reason fits the flag, a high flag is only cleared
 * with a quote that covers it, numbers in a fix were said). If a check fails, M1 gets one rewrite with the
 * problems listed. An answer that still fails is dropped and plain code's flag stands.
 */
import { MAX_RECHECK, WHOLE_NOTE_CHARS, WHOLE_VISIT_CHARS } from "./config";
import { M1_MODEL, SullyError, chat, type ChatMessage, type ChatRequest } from "./sully";
import { sameSubject, subjectKey } from "./terms";
import type { ApiCall, CheckId, CheckResult, Fact, Flag, FlagReview, Issue, NoteLine, Turn } from "./types";

export function systemPrompt(): string {
  return `You check a clinical note against the conversation of the visit it was written from. Plain code compared the facts in the note with the facts said in the visit and raised the flags below. Plain code matches words, so some flags are false: the same thing said in other words, an abbreviation, a value that comes from the chart and not the talk.

For each flag, read the note lines and visit turns shown with it, then decide:
- "real": the flag is right. The note says something nobody said, contradicts what was said, or leaves out something said that belongs in a clinical note.
- "not_real": the note is right after all. Give "why":
  - "covered" (missed flags): a note line shown says the same thing in other words. Cite that line in "lines".
  - "paraphrase" (invented or conflict flags): a turn shown says the same thing in other words and agrees with the note. Cite that turn in "turns".
  - "from_chart" (invented flags about vitals, results, past history or a known diagnosis only): it is the kind of fact taken from the record, not the conversation (such as the type of a condition the visit talks about), and nothing said contradicts it.
  - "not_clinical" (missed flags only): small talk or a detail with no place in a clinical note.

Rules:
- Use only the lines and turns shown. Never assume something was said that is not shown. Some flags are shown with the whole visit conversation or the whole note (printed once at the top): for those, search all of it.
- A missed flag that names several things is "covered" only when the note covers every one of them; if some are covered and some are not, it is real and the fix adds only what is missing.
- "covered" and "paraphrase" need the same meaning, not the same words: a note line covers or says what was said when it means the same thing, even in shorter, more general or clinical words, and even when it leaves out a minor detail (when something happened, how it was phrased, small talk around it). It does not when it gives a different medicine, dose, how often, side, number or duration, or turns a has into a denies: then the flag is real, and the fix gives what was said.
- A standard clinical name or abbreviation for what was said is the same thing in other words: "BMP" for a blood test of kidney function and potassium, "hypertension" for high blood pressure, "NKDA" for no drug allergies, "dyspnea on exertion" for out of breath on the stairs.
- A medicine, dose, how often, allergy, side, plan or has-versus-denies difference is real unless a turn shown says the same as the note.
- A value said first and corrected later in the visit: the later value is what counts.
- Something a family member has is not the patient's.
- For a real conflict flag, "fix" is the note line rewritten so it matches what was said, using only words and numbers from the lines and turns shown. For a real invented flag, "fix" is the note line with the invented part taken out, or exactly "Remove this line." when nothing is left. Else null. For a real missed flag, "fix" is one short sentence to add to the note, from the turns shown; else null.
- "reason": one or two plain sentences, written before the verdict, citing ids like T12 or N4.

Return JSON only:
{"reviews": [{"flag": "F1", "reason": "...", "verdict": "real", "why": null, "turns": ["T12"], "lines": ["N4"], "fix": "..."}]}
One review per flag, in the order given.`;
}

const WORD = /[a-z0-9]+/g;
const STOP = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "is", "are", "was", "it", "you", "i", "your", "my", "that", "this", "be", "do", "have", "has", "had", "at", "so", "we", "she", "he", "her", "his", "they", "about", "any", "no", "not", "yes", "okay", "ok", "just", "like", "um", "uh"]);
const words = (s: string) => new Set((s.toLowerCase().match(WORD) ?? []).filter((w) => !STOP.has(w)));

function overlap(a: Set<string>, text: string): number {
  let n = 0;
  for (const w of words(text)) if (a.has(w)) n++;
  return n;
}

/** What M1 is shown for one flag: the lines and turns it may cite. */
export type Context = { flag: Flag; lines: NoteLine[]; turns: Turn[]; whole?: boolean; wholeNote?: boolean };

export function contextFor(flag: Flag, lines: NoteLine[], turns: Turn[], facts: Fact[]): Context {
  const body = lines.filter((l) => !l.heading);
  const byId = new Map(facts.map((f) => [f.id, f]));
  const subjectWords = new Set([...words(flag.subject), ...words(subjectKey(flag.subject))]);
  for (const id of [...flag.noteFacts, ...flag.transcriptFacts]) {
    const f = byId.get(id);
    if (f?.quote) for (const w of words(f.quote)) subjectWords.add(w);
  }
  const nearTurns = (ids: string[]) => {
    const n = ids.map((id) => Number(id.slice(1)));
    return turns.filter((t) => n.some((x) => Math.abs(t.n - x) <= 1));
  };
  // Note lines: the flag's own, plus the 4 most like the subject (missed flags look for a line that covers it).
  const ownLines = body.filter((l) => flag.lines.includes(l.id));
  const likeLines = body
    .filter((l) => !flag.lines.includes(l.id))
    .map((l) => ({ l, s: overlap(subjectWords, l.text) + (facts.some((f) => f.side === "note" && f.line === l.id && sameSubject(f.key, subjectKey(flag.subject))) ? 3 : 0) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, flag.kind === "missed" ? 5 : 2)
    .map((x) => x.l);
  // Turns: the flag's own with one either side, plus the 5 most like the subject (invented flags look for a paraphrase).
  const own = nearTurns(flag.turns);
  const like = turns
    .filter((t) => !own.includes(t))
    .map((t) => ({ t, s: overlap(subjectWords, t.text) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, flag.kind === "missed" ? 2 : 5)
    .map((x) => x.t);
  const byN = <T extends { n: number }>(xs: T[]) => [...new Set(xs)].sort((a, b) => a.n - b.n);
  // "Nothing about X was said" can only be cleared against every turn.
  const whole = flag.kind === "invented" && turns.reduce((n, t) => n + t.text.length + 20, 0) <= WHOLE_VISIT_CHARS;
  if (whole) return { flag, lines: byN([...ownLines, ...likeLines]), turns, whole: true };
  // "The note leaves out X" can only be cleared against every note line.
  const wholeNote = flag.kind === "missed" && body.reduce((n, l) => n + l.text.length + 20, 0) <= WHOLE_NOTE_CHARS;
  if (wholeNote) return { flag, lines: body, turns: byN([...own, ...like]), wholeNote: true };
  return { flag, lines: byN([...ownLines, ...likeLines]), turns: byN([...own, ...like]) };
}

const turnLine = (t: Turn) => `  ${t.id} ${t.speaker} (${t.role}): ${t.text}`;
const noteLine = (l: NoteLine) => `  ${l.id} (${l.section || "Note"}): ${l.text}`;

export function reviewMessage(contexts: Context[]): string {
  const wholeOnce = contexts.find((c) => c.whole);
  const noteOnce = contexts.find((c) => c.wholeNote);
  const top =
    (noteOnce ? `WHOLE NOTE (for the flags marked "whole note"):\n${noteOnce.lines.map(noteLine).join("\n")}\n\n` : "") +
    (wholeOnce ? `WHOLE VISIT CONVERSATION (for the flags marked "whole visit"):\n${wholeOnce.turns.map(turnLine).join("\n")}\n\n` : "") +
    (noteOnce || wholeOnce ? "FLAGS:\n\n" : "");
  return (
    top +
    contexts
      .map((c) => {
        const f = c.flag;
        const head = `${f.id} (${f.kind}${f.field ? `, ${f.field}` : ""}, ${f.severity}): ${f.text}`;
        const ls = c.wholeNote ? "  whole note (above)" : c.lines.length ? c.lines.map(noteLine).join("\n") : "  (none)";
        const ts = c.whole ? "  whole visit (above)" : c.turns.length ? c.turns.map(turnLine).join("\n") : "  (none)";
        return `${head}\nNote lines:\n${ls}\nVisit turns:\n${ts}`;
      })
      .join("\n\n")
  );
}

export function reviewRequest(messages: ChatMessage[]): ChatRequest {
  return { model: M1_MODEL, messages, response_format: { type: "json_object" }, temperature: 0, max_completion_tokens: 6000, reasoning_effort: "none" };
}

export function rewriteMessage(issues: Issue[]): string {
  return `The app checked your reviews and found these problems:
${issues.slice(0, 30).map((i) => `- ${i.flag ? `${i.flag}: ` : ""}${i.text}`).join("\n")}

Return every review again in the same JSON shape and fix every problem. Cite only the lines and turns shown with each flag.`;
}

export async function callReview(messages: ChatMessage[], label: string): Promise<{ raw: unknown; call: ApiCall }> {
  const { content, call } = await chat(reviewRequest(messages), label);
  const raw = parseJson(content);
  if (!raw) throw new SullyError({ title: "The recheck could not be read", message: "M1 did not return valid JSON. Run the check again; the request is in the API calls panel.", requestId: call.requestId }, call);
  return { raw, call };
}

export function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

type RawReview = { flag?: unknown; reason?: unknown; verdict?: unknown; why?: unknown; turns?: unknown; lines?: unknown; fix?: unknown };
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.toUpperCase().trim()) : []);

const LABELS: Record<CheckId, string> = {
  verdict: "Every flag has one verdict",
  cited: "Cites only lines and turns shown",
  reason: "Every verdict has a reason",
  quote: "A cleared flag cites what covers it",
  high: "Fixed facts are never waved away",
  fix_numbers: "Numbers in a fix were said",
  fix_words: "Fixes are plain note sentences",
};

/** Checks M1's reviews. Returns the reviews that passed (by flag) and the problems. */
export function checkReviews(raw: unknown, contexts: Context[]): { reviews: Map<string, FlagReview>; issues: Issue[]; checks: CheckResult[] } {
  const list = ((raw as { reviews?: RawReview[] } | undefined)?.reviews ?? []) as RawReview[];
  const issues: Issue[] = [];
  const reviews = new Map<string, FlagReview>();
  const byFlag = new Map(contexts.map((c) => [c.flag.id, c]));
  const seen = new Set<string>();
  for (const r of list) {
    const id = typeof r.flag === "string" ? r.flag.toUpperCase().trim() : "";
    const c = byFlag.get(id);
    if (!c) continue;
    if (seen.has(id)) {
      issues.push({ check: "verdict", flag: id, text: "Answered twice. Give one review per flag." });
      continue;
    }
    seen.add(id);
    const f = c.flag;
    const verdict = r.verdict === "real" || r.verdict === "not_real" ? r.verdict : null;
    const why = r.why === "covered" || r.why === "paraphrase" || r.why === "from_chart" || r.why === "not_clinical" ? r.why : null;
    const reason = typeof r.reason === "string" ? r.reason.trim() : "";
    const turns = ids(r.turns);
    const lines = ids(r.lines);
    const fix = typeof r.fix === "string" && r.fix.trim() ? r.fix.trim() : null;
    const before = issues.length;
    if (!verdict) issues.push({ check: "verdict", flag: id, text: 'verdict must be "real" or "not_real".' });
    if (!reason || reason.length > 500) issues.push({ check: "reason", flag: id, text: "Give a reason of one or two sentences." });
    const shownT = new Set(c.turns.map((t) => t.id));
    const shownL = new Set(c.lines.map((l) => l.id));
    const badT = turns.filter((t) => !shownT.has(t));
    const badL = lines.filter((l) => !shownL.has(l));
    if (badT.length || badL.length) issues.push({ check: "cited", flag: id, text: `Cites ${[...badT, ...badL].join(", ")}, which ${badT.length + badL.length === 1 ? "was" : "were"} not shown with this flag.` });
    if (verdict === "not_real") {
      if (!why) issues.push({ check: "quote", flag: id, text: 'A not_real verdict needs "why": covered, paraphrase, from_chart or not_clinical.' });
      if (why === "covered" && (f.kind !== "missed" || !lines.some((l) => shownL.has(l)))) issues.push({ check: "quote", flag: id, text: f.kind !== "missed" ? '"covered" is only for missed flags.' : "Cite the note line that covers it." });
      if (why === "paraphrase" && (f.kind === "missed" || !turns.some((t) => shownT.has(t)))) issues.push({ check: "quote", flag: id, text: f.kind === "missed" ? 'For a missed flag use "covered" with the note line.' : "Cite the turn that says the same thing." });
      if (why === "from_chart" && !(f.kind === "invented" && ["vital", "result", "history", "problem"].includes(f.factKind))) issues.push({ check: "high", flag: id, text: '"from_chart" is only for invented vitals, results or past history.' });
      if (why === "not_clinical" && (f.kind !== "missed" || f.severity === "high")) issues.push({ check: "high", flag: id, text: f.kind !== "missed" ? '"not_clinical" is only for missed flags.' : "A missed medicine, allergy or plan is never small talk." });
      if (f.field === "identity") issues.push({ check: "high", flag: id, text: "The patient's name, age or sex in the note must match the visit; this flag stands." });
      if (why === "paraphrase" && f.kind === "conflict") {
        // The turn cited must share a word with the note's fact, so the clearance is grounded.
        const text = c.turns.filter((t) => turns.includes(t.id)).map((t) => t.text).join(" ");
        const sub = words(`${f.subject} ${subjectKey(f.subject)}`);
        if (![...words(text)].some((w) => sub.has(w))) issues.push({ check: "quote", flag: id, text: `The turn cited does not mention ${f.subject}.` });
      }
    }
    if (fix) {
      const heard = c.turns.map((t) => t.text).join(" ") + " " + c.lines.map((l) => l.text).join(" ");
      const said = new Set((heard.match(/\d+(?:\.\d+)?/g) ?? []).map(Number));
      const wordNums = numberWords(heard);
      const extra = (fix.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => !said.has(n) && !wordNums.has(n));
      if (extra.length) issues.push({ check: "fix_numbers", flag: id, text: `The fix uses ${extra.join(", ")}, which no line or turn shown says.`, noRewrite: false });
      if (fix.length > 300 || /\b(F\d+|T\d+|N\d+)\b/.test(fix) || /\b(AI|model|transcript)\b/.test(fix)) issues.push({ check: "fix_words", flag: id, text: "Write the fix as a plain note sentence under 300 characters, with no ids and no mention of the transcript." });
    }
    if (issues.length === before) reviews.set(id, { verdict: verdict!, why: verdict === "not_real" ? why : null, reason, turns, lines, fix: verdict === "real" ? fix : null, source: "m1" });
  }
  for (const c of contexts) if (!seen.has(c.flag.id)) issues.push({ check: "verdict", flag: c.flag.id, text: "No review for this flag." });
  const checks: CheckResult[] = (Object.keys(LABELS) as CheckId[]).map((k) => {
    const bad = issues.filter((i) => i.check === k);
    return { id: k, label: LABELS[k], pass: bad.length === 0, detail: bad.length ? bad.map((i) => `${i.flag ?? ""} ${i.text}`.trim()).slice(0, 4).join(" ") : "Passed" };
  });
  return { reviews, issues, checks };
}

const SMALL: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Numbers said as words ("twenty", "one forty two", "five hundred"), so a fix may use the digits. */
export function numberWords(text: string): Set<number> {
  const out = new Set<number>();
  const ws = text.toLowerCase().replace(/-/g, " ").match(/[a-z]+/g) ?? [];
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    let v: number | undefined = SMALL[w] ?? TENS[w];
    if (v === undefined) continue;
    if (TENS[w] !== undefined && SMALL[ws[i + 1]] !== undefined && SMALL[ws[i + 1]] < 10) v += SMALL[ws[i + 1]];
    out.add(v);
    if (ws[i + 1] === "hundred") out.add(v * 100);
    if (ws[i + 1] === "thousand") out.add(v * 1000);
    if (ws[i + 1] === "hundred" && (SMALL[ws[i + 2]] !== undefined || TENS[ws[i + 2]] !== undefined)) out.add(v * 100 + (SMALL[ws[i + 2]] ?? TENS[ws[i + 2]]));
    // "one forty two" = 142 (blood pressure, weight).
    if (SMALL[w] !== undefined && SMALL[w] < 10 && TENS[ws[i + 1]] !== undefined) {
      const tail = TENS[ws[i + 1]] + (SMALL[ws[i + 2]] !== undefined && SMALL[ws[i + 2]] < 10 ? SMALL[ws[i + 2]] : 0);
      out.add(SMALL[w] * 100 + tail);
      out.add(SMALL[w] * 100 + TENS[ws[i + 1]]);
    }
  }
  return out;
}

export const RECHECK_LIMIT = MAX_RECHECK;
