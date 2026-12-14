/**
 * Step 3, in plain code: turn Text to JSON's output into facts, match every note fact to what was said, and
 * raise a flag for each mismatch. No model.
 *
 *   supported  a note fact with a matching fact in the visit that agrees on dose, how often, side, has or
 *              denies, and whose fact it is
 *   invented   a note fact nobody said
 *   conflict   a note fact the visit contradicts (value, how often, side, status, family vs patient, a value
 *              corrected later in the visit, or the patient's name, age or sex)
 *   missed     something said in the visit (a medicine, an allergy, a plan, a symptom ...) the note leaves out
 */
import { findQuote } from "./quote";
import { containsSubject, frequency, numbersIn, numbersWithin, sameSubject, subjectKey } from "./terms";
import type { ConflictField, Fact, FactKind, FactStatus, Flag, NoteLine, Severity, SpeakerRole, Turn, Visit } from "./types";

type RawFact = { line?: unknown; kind?: unknown; subject?: unknown; value?: unknown; side?: unknown; status?: unknown; about?: unknown; quote?: unknown };

const KINDS: FactKind[] = ["medication", "allergy", "problem", "symptom", "exam", "vital", "result", "procedure", "plan", "history", "social", "identity"];
const STATUSES: FactStatus[] = ["present", "absent", "uncertain", "stopped"];

/** Which kinds of fact can stand for each other when checking that something was said at all. */
const COMPAT: Record<FactKind, FactKind[]> = {
  medication: ["medication", "plan", "history"],
  allergy: ["allergy"],
  problem: ["problem", "symptom", "history", "result", "exam", "plan"],
  symptom: ["symptom", "problem", "exam", "history"],
  exam: ["exam", "vital", "symptom", "problem", "result"],
  vital: ["vital", "exam", "result"],
  result: ["result", "vital", "exam", "problem", "plan"],
  procedure: ["procedure", "plan", "history"],
  plan: ["plan", "medication", "procedure", "result"],
  history: ["history", "problem", "procedure", "social", "medication", "symptom"],
  social: ["social", "history"],
  identity: ["identity"],
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Facts from every chunk, with ids, keys, numbers and quote checks. Facts pointing at a line that does not exist are dropped. */
export function buildFacts(visit: Pick<Visit, "lines" | "turns">, chunks: Array<{ side: "note" | "transcript"; raw: unknown }>): Fact[] {
  const lines = new Map(visit.lines.map((l) => [l.id, l.text]));
  const turns = new Map(visit.turns.map((t) => [t.id, t]));
  const out: Fact[] = [];
  const seen = new Set<string>();
  for (const c of chunks) {
    const list = ((c.raw as { facts?: RawFact[] } | undefined)?.facts ?? []) as RawFact[];
    for (const r of list) {
      const line = str(r.line)?.toUpperCase().replace(/[^A-Z0-9]/g, "") ?? "";
      const text = c.side === "note" ? lines.get(line) : turns.get(line)?.text;
      const kind = KINDS.includes(r.kind as FactKind) ? (r.kind as FactKind) : null;
      const subject = str(r.subject);
      if (text === undefined || !kind || !subject) continue;
      const value = str(r.value);
      const quote = str(r.quote);
      const key = subjectKey(subject);
      const dedupe = `${c.side}|${line}|${kind}|${key}|${value ?? ""}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      // A side counts only when the line or turn itself names one: Text to JSON carries "right" over from the
      // sentence before ("Mild swelling by evening" after "right knee pain"), which would raise a false side flag.
      const named = /\b(left|right|both|bilateral(ly)?|l|r|lt|rt)\b/i.test(text);
      const side = named && (r.side === "left" || r.side === "right" || r.side === "both") ? r.side : null;
      const prefix = c.side === "note" ? "NF" : "TF";
      out.push({
        id: `${prefix}${out.filter((f) => f.side === c.side).length + 1}`,
        side: c.side,
        line,
        kind,
        subject,
        key,
        value,
        numbers: kind === "identity" && key !== "age" ? [] : numbersIn(value),
        freq: kind === "medication" || kind === "plan" ? frequency(value) ?? frequency(quote) : null,
        laterality: side,
        status: STATUSES.includes(r.status as FactStatus) ? (r.status as FactStatus) : "present",
        about: r.about === "family" || r.about === "other" ? r.about : "patient",
        quote,
        found: Boolean(findQuote(text, quote)),
        role: c.side === "transcript" ? turns.get(line)?.role : undefined,
      });
    }
  }
  const order = (f: Fact) => Number(f.line.slice(1));
  return [...out.filter((f) => f.side === "note").sort((a, b) => order(a) - order(b)), ...out.filter((f) => f.side === "transcript").sort((a, b) => order(a) - order(b))];
}

const turnN = (f: Fact) => Number(f.line.slice(1));
const negative = (s: FactStatus) => s === "absent" || s === "stopped";
const ROLE_WORDS: Record<SpeakerRole, string> = { clinician: "the clinician", patient: "the patient", family: "a family member", interpreter: "the interpreter", other: "someone" };
const STATUS_WORDS: Record<FactStatus, string> = { present: "present", absent: "absent or denied", uncertain: "uncertain", stopped: "stopped" };

const HIGH_KINDS: FactKind[] = ["medication", "allergy", "plan", "exam", "vital", "result", "procedure", "identity"];

function inventedSeverity(f: Fact): Severity {
  if (HIGH_KINDS.includes(f.kind)) return f.status === "absent" && (f.kind === "exam" || f.kind === "result") ? "medium" : "high";
  // A denied symptom, or a suspected diagnosis in the assessment ("concerning for heart failure"), is low: the
  // first is a template line, the second is the clinician's own reasoning to sign off on.
  if (f.kind === "symptom" || f.kind === "problem") return negative(f.status) || (f.kind === "problem" && f.status === "uncertain") ? "low" : "medium";
  return "medium";
}
function missedSeverity(f: Fact): Severity {
  if (f.kind === "allergy" && f.status === "present") return "high";
  if (f.kind === "medication" && f.status !== "absent") return "high";
  // A plan to do or stop something is high; a plan not to do something ("I won't use amoxicillin") is low.
  if (f.kind === "plan") return f.status === "present" || f.status === "stopped" ? "high" : f.status === "uncertain" ? "medium" : "low";
  if (f.kind === "symptom" || f.kind === "problem") return f.status === "present" ? "medium" : "low";
  if (f.kind === "exam" || f.kind === "vital" || f.kind === "result") return negative(f.status) ? "low" : "medium";
  if (f.kind === "history" && f.about === "family") return "medium";
  return "low";
}
function conflictSeverity(f: Fact, field: ConflictField): Severity {
  if (field === "identity" || field === "about" || field === "side" || field === "corrected" || field === "frequency") return "high";
  if (field === "status") return f.kind === "history" || f.kind === "social" ? "medium" : "high";
  return f.kind === "history" || f.kind === "social" || f.kind === "symptom" ? "medium" : "high";
}

/** "3 days" -> 3, "2 weeks" -> 14, "about a month" -> 30; null when the value gives no duration. */
function durationDays(value: string | null): number | null {
  if (!value) return null;
  const m = value.toLowerCase().match(/\b(\d+(?:\.\d+)?|an?|one)\s*(hour|day|week|month|year)s?\b/);
  if (!m) return null;
  const n = /^\d/.test(m[1]) ? Number(m[1]) : 1;
  const per: Record<string, number> = { hour: 1 / 24, day: 1, week: 7, month: 30, year: 365 };
  return n * per[m[2]];
}

const said = (f: Fact) => (f.quote ? `"${f.quote}"` : f.value ? `${f.subject} ${f.value}` : f.subject);
const at = (f: Fact) => `(${f.line})`;

/** Is a note fact a generic "no known allergies" line? */
const noAllergies = (f: Fact) => f.kind === "allergy" && negative(f.status) && f.key === "drug allergies";

export function buildFlags(visit: Pick<Visit, "patient">, facts: Fact[], lines: NoteLine[], turns: Turn[] = []): { flags: Flag[]; matches: Record<string, string[]> } {
  const note = facts.filter((f) => f.side === "note");
  const talk = facts.filter((f) => f.side === "transcript");
  const lineText = new Map(lines.map((l) => [l.id, l.text]));
  const turnText = new Map(turns.map((t) => [t.id, t.text]));
  const flags: Omit<Flag, "id">[] = [];
  const matches: Record<string, string[]> = {};
  const usedTalk = new Set<string>();

  for (const nf of note) {
    // Identity: the note's name, age and sex against what staff entered and what was said.
    if (nf.kind === "identity") {
      const problem = identityProblem(visit, nf, talk);
      if (problem) flags.push({ kind: "conflict", field: "identity", severity: "high", factKind: nf.kind, subject: nf.subject, text: problem.text, noteFacts: [nf.id], transcriptFacts: problem.tf.map((t) => t.id), lines: [nf.line], turns: problem.tf.map((t) => t.line), state: "open" });
      else matches[nf.id] = talk.filter((t) => t.kind === "identity" && sameSubject(nf.key, t.key)).map((t) => t.id);
      continue;
    }

    // "No known allergies" while an allergy was named in the visit.
    if (noAllergies(nf)) {
      const named = talk.filter((t) => t.kind === "allergy" && t.status === "present" && t.about === "patient");
      if (named.length) {
        named.forEach((t) => usedTalk.add(t.id));
        flags.push({
          kind: "conflict",
          field: "status",
          severity: "high",
          factKind: "allergy",
          subject: "allergies",
          text: `The note says ${said(nf)} ${at(nf)}, but in the visit ${named.map((t) => `${ROLE_WORDS[t.role ?? "other"]} said ${said(t)} ${at(t)}`).join("; ")}.`,
          noteFacts: [nf.id],
          transcriptFacts: named.map((t) => t.id),
          lines: [nf.line],
          turns: named.map((t) => t.line),
          state: "open",
        });
        continue;
      }
    }

    const cands = talk.filter((t) => COMPAT[nf.kind].includes(t.kind) && (sameSubject(nf.key, t.key) || (noAllergies(nf) && noAllergies({ ...t, side: "note" } as Fact))));
    if (!cands.length) {
      flags.push({
        kind: "invented",
        severity: inventedSeverity(nf),
        factKind: nf.kind,
        subject: nf.subject,
        text: `The note says "${lineText.get(nf.line) ?? nf.subject}" ${at(nf)}, but nothing about ${nf.subject} was said in the visit.`,
        noteFacts: [nf.id],
        transcriptFacts: [],
        lines: [nf.line],
        turns: [],
        state: "open",
      });
      continue;
    }
    cands.forEach((t) => usedTalk.add(t.id));
    const conflict = compare(nf, cands, note, talk, turnText);
    if (conflict) {
      // Two facts on one line with the same problem (two numbers in "140s/90s, occasionally 150") are one flag.
      const twin = flags.find((f) => f.kind === "conflict" && f.field === conflict.field && f.lines.join() === nf.line && f.turns.join() === [...new Set(conflict.tf.map((t) => t.line))].join());
      if (twin) {
        twin.noteFacts.push(nf.id);
        continue;
      }
      flags.push({ kind: "conflict", field: conflict.field, severity: conflictSeverity(nf, conflict.field), factKind: nf.kind, subject: nf.subject, text: conflict.text, noteFacts: [nf.id], transcriptFacts: conflict.tf.map((t) => t.id), lines: [nf.line], turns: [...new Set(conflict.tf.map((t) => t.line))], state: "open" });
    } else {
      matches[nf.id] = cands.map((t) => t.id);
    }
  }

  // The same invented subject on several lines ("type 2 diabetes" in the HPI, history and plan) is one flag,
  // kept on the first line it appears.
  const inventedBy = new Map<string, Omit<Flag, "id">>();
  const folded = new Set<Omit<Flag, "id">>();
  for (const f of flags) {
    if (f.kind !== "invented") continue;
    const key = subjectKey(f.subject);
    const first = inventedBy.get(key);
    if (!first) {
      inventedBy.set(key, f);
      continue;
    }
    first.lines = [...new Set([...first.lines, ...f.lines])];
    first.noteFacts = [...new Set([...first.noteFacts, ...f.noteFacts])];
    if (rank(f.severity) < rank(first.severity)) first.severity = f.severity;
    folded.add(f);
  }
  for (let i = flags.length - 1; i >= 0; i--) if (folded.has(flags[i])) flags.splice(i, 1);
  for (const f of inventedBy.values()) {
    if (f.lines.length > 1) f.text = f.text.replace(/, but nothing about/, ` (and ${f.lines.length - 1} more line${f.lines.length > 2 ? "s" : ""}: ${f.lines.slice(1).join(", ")}), but nothing about`);
  }

  // Missed: what was said that no note fact covers. One flag per subject.
  const groups = new Map<string, Fact[]>();
  for (const tf of talk) {
    if (tf.kind === "identity" || usedTalk.has(tf.id) || tf.about === "other") continue;
    if (tf.about === "family" && tf.kind !== "history" && tf.kind !== "problem") continue;
    if (tf.status === "uncertain" && tf.kind !== "plan") continue;
    const covered = note.some((nf) => COMPAT[tf.kind].includes(nf.kind) && sameSubject(nf.key, tf.key)) || (tf.kind === "allergy" && negative(tf.status) && note.some(noAllergies));
    if (covered) continue;
    const g = [...groups.keys()].find((k) => sameSubject(k, tf.key) && groups.get(k)![0].kind === tf.kind);
    if (g) groups.get(g)!.push(tf);
    else groups.set(tf.key, [tf]);
  }
  // Subjects left out from the same turn become one flag ("ibuprofen for my back": ibuprofen and back pain).
  const merged: Fact[][] = [];
  for (const list of groups.values()) {
    const turns = new Set(list.map((t) => t.line));
    const into = merged.find((m) => m.some((t) => turns.has(t.line)));
    if (into) into.push(...list);
    else merged.push([...list]);
  }
  for (const list of merged) {
    const sev = list.map(missedSeverity).sort((a, b) => rank(a) - rank(b))[0];
    const first = [...list].sort((a, b) => rank(missedSeverity(a)) - rank(missedSeverity(b)))[0];
    const subjects = [...new Set(list.map((t) => t.subject))];
    const named = subjects.length > 1 ? `${subjects.slice(0, -1).join(", ")} or ${subjects[subjects.length - 1]}` : subjects[0];
    const times = list.filter((t) => t.subject === first.subject).length;
    flags.push({
      kind: "missed",
      severity: sev,
      factKind: first.kind,
      subject: subjects.join(", "),
      text: `In the visit ${ROLE_WORDS[first.role ?? "other"]} said ${said(first)} ${at(first)}${times > 1 ? ` (and ${times - 1} more time${times > 2 ? "s" : ""})` : ""}, but the note does not mention ${named}.`,
      noteFacts: [],
      transcriptFacts: list.map((t) => t.id),
      lines: [],
      turns: [...new Set(list.map((t) => t.line))],
      state: "open",
    });
  }

  const order = (f: Omit<Flag, "id">) => rank(f.severity) * 1e6 + (f.lines[0] ? Number(f.lines[0].slice(1)) : 5e5 + Number(f.turns[0]?.slice(1) ?? 0));
  const sorted = flags.sort((a, b) => order(a) - order(b)).map((f, i) => ({ ...f, id: `F${i + 1}` }));
  return { flags: sorted, matches };
}

export const rank = (s: Severity) => (s === "high" ? 0 : s === "medium" ? 1 : 2);

function compare(nf: Fact, cands: Fact[], note: Fact[], talk: Fact[], turnText: Map<string, string>): { field: ConflictField; text: string; tf: Fact[] } | undefined {
  // Facts with the very same subject come first ("home blood pressure" is not compared with the office reading).
  const exact = cands.filter((t) => t.key === nf.key);
  const base = exact.length ? exact : cands;
  const same = base.filter((t) => t.kind === nf.kind);
  const pool = same.length ? same : base;
  const who = (t: Fact) => ROLE_WORDS[t.role ?? "other"];

  // Whose fact: the note gives the patient something only a family member has.
  if (nf.about === "patient" && pool.every((t) => t.about === "family")) {
    return { field: "about", tf: pool, text: `The note gives the patient ${nf.subject} ${at(nf)}, but in the visit it was a family member's: ${said(pool[0])} ${at(pool[0])}.` };
  }
  // Has or denies: no fact in the visit about the same thing agrees ("feet look good" says nothing about lesions).
  // A past history item is "stopped" or "present" depending on how it was read; only a denial disagrees with it.
  const pastAgrees = (t: Fact) => nf.kind === "history" && t.status !== "absent" && nf.status !== "absent";
  const agrees = (t: Fact) => negative(t.status) === negative(nf.status) || t.status === "uncertain" || nf.status === "uncertain" || pastAgrees(t);
  const specific = (k: string) => k.split(/\s+/).length >= 2;
  const otherSide = (t: Fact) => !!nf.laterality && !!t.laterality && nf.laterality !== "both" && t.laterality !== "both" && nf.laterality !== t.laterality;
  const sameThing = pool.filter((t) => !otherSide(t) && (t.key === nf.key || containsSubject(t.key, nf.key) || (specific(t.key) && containsSubject(nf.key, t.key))));
  if (sameThing.length && !sameThing.some(agrees)) {
    // "Right knee pain" in the note, "the right one is fine" and "my left knee" in the visit: a side swap.
    const flipped = pool.filter((t) => otherSide(t) && agrees(t) && t.status !== "uncertain");
    if (flipped.length) {
      const f = flipped[flipped.length - 1];
      return { field: "side", tf: [f], text: `The note says ${nf.laterality} ${at(nf)}, but in the visit ${who(f)} said ${f.laterality}: ${said(f)} ${at(f)}.` };
    }
    const t = sameThing[sameThing.length - 1];
    return { field: "status", tf: [t], text: `The note has ${nf.subject} as ${STATUS_WORDS[nf.status]} ${at(nf)}, but in the visit ${who(t)} said ${said(t)} ${at(t)}.` };
  }
  // Side: among the facts that agree with the note (a "the right one is fine" does not make right knee pain right).
  if (nf.laterality && nf.laterality !== "both") {
    const sided = pool.filter((t) => t.laterality && agrees(t));
    // The note describing the other side too (left ear normal, right ear red) is both sides examined, not a swap.
    const otherSideInNote = (side: string | null) => note.some((o) => o.id !== nf.id && o.key === nf.key && o.laterality === side);
    if (sided.length && !sided.some((t) => t.laterality === nf.laterality) && !sided.some((t) => otherSideInNote(t.laterality))) {
      const t = sided[sided.length - 1];
      return { field: "side", tf: [t], text: `The note says ${nf.laterality} ${at(nf)}, but in the visit ${who(t)} said ${t.laterality}: ${said(t)} ${at(t)}.` };
    }
  }
  // Numbers: compared with the latest fact of the same kind that has numbers (a later correction wins).
  if (nf.numbers.length && same.length) {
    const numbered = same.filter((t) => t.numbers.length).sort((a, b) => turnN(a) - turnN(b));
    if (numbered.length) {
      const latest = numbered[numbered.length - 1];
      if (!numbersWithin(nf.numbers, latest.numbers)) {
        const earlier = numbered.slice(0, -1).find((t) => numbersWithin(nf.numbers, t.numbers));
        // A vital sign or result is measured, not corrected: a home reading and the office reading are both right.
        if (nf.kind !== "vital" && nf.kind !== "result" && earlier && turnN(earlier) < turnN(latest) && !numbered.slice(0, -1).some((t) => numbersWithin(nf.numbers, t.numbers) && numbersWithin(latest.numbers, t.numbers))) {
          return { field: "corrected", tf: [earlier, latest], text: `The note says ${nf.subject} ${nf.value ?? ""} ${at(nf)}. That was said first ${at(earlier)}, but later in the visit ${who(latest)} corrected it: ${said(latest)} ${at(latest)}.`.replace(/\s+/g, " ") };
        }
        // The note's numbers may come from several things said about it ("7.4, down from 8.1" read as two facts).
        // ...and against the whole turns they were said in ("or the fever goes over 104" in the same sentence).
        const heardNums = [...new Set(numbered.flatMap((t) => [...t.numbers, ...numbersIn(t.quote), ...numbersIn(turnText.get(t.line) ?? null)]))];
        if (!numbered.some((t) => numbersWithin(nf.numbers, t.numbers)) && !numbersWithin(nf.numbers, heardNums)) {
          return { field: "value", tf: [latest], text: `The note says ${nf.subject} ${nf.value ?? ""} ${at(nf)}, but in the visit ${who(latest)} said ${said(latest)} ${at(latest)}.`.replace(/\s+/g, " ") };
        }
      }
    }
  }
  // Duration: the visit's fact has none, but the same turn gives one ("this sinus thing for about ten days now",
  // read as a separate "sinus symptoms" fact). The note's "for 3 days" is checked against it.
  const nd = durationDays(nf.value);
  if (nd !== null && same.length && !same.some((t) => durationDays(t.value) !== null)) {
    const turnsOf = new Set(same.map((t) => t.line));
    const near = talk.filter((t) => turnsOf.has(t.line) && t.kind === nf.kind && durationDays(t.value) !== null);
    if (near.length && !near.some((t) => Math.abs(durationDays(t.value)! - nd) < 0.5)) {
      const t = near[0];
      return { field: "value", tf: [t], text: `The note says ${nf.subject} ${nf.value} ${at(nf)}, but in the visit ${who(t)} said ${said(t)} ${at(t)}.`.replace(/\s+/g, " ") };
    }
  }
  // How often.
  if (nf.freq && same.length) {
    const timed = same.filter((t) => t.freq);
    if (timed.length && !timed.some((t) => t.freq === nf.freq)) {
      const t = timed[timed.length - 1];
      return { field: "frequency", tf: [t], text: `The note says ${nf.subject} ${nf.value ?? ""} ${at(nf)}, but in the visit ${who(t)} said ${said(t)} ${at(t)}.`.replace(/\s+/g, " ") };
    }
  }
  return undefined;
}

const SEX: Array<[RegExp, string]> = [
  [/\b(female|woman|f|girl|lady|she|her)\b/, "female"],
  [/\b(male|man|m|boy|gentleman|he|his)\b/, "male"],
];
function sexOf(s: string | null | undefined): string | null {
  if (!s) return null;
  const v = s.toLowerCase();
  for (const [re, x] of SEX) if (re.test(v)) return x;
  return null;
}

function identityProblem(visit: Pick<Visit, "patient">, nf: Fact, talk: Fact[]): { text: string; tf: Fact[] } | undefined {
  const said = talk.filter((t) => t.kind === "identity" && sameSubject(nf.key, t.key));
  if (nf.key === "age" && nf.numbers.length) {
    const age = nf.numbers[0];
    if (visit.patient.age !== undefined && Math.abs(visit.patient.age - age) > 0) return { text: `The note gives the patient's age as ${age} ${at(nf)}, but the visit was entered for a patient aged ${visit.patient.age}.`, tf: said };
    const spoken = said.find((t) => t.numbers.length && !t.numbers.includes(age));
    if (spoken) return { text: `The note gives the patient's age as ${age} ${at(nf)}, but in the visit the age said was ${spoken.numbers[0]} ${at(spoken)}.`, tf: [spoken] };
  }
  if (nf.key === "sex" || nf.key === "gender") {
    const s = sexOf(nf.value ?? nf.quote);
    const entered = sexOf(visit.patient.sex);
    if (s && entered && s !== entered) return { text: `The note gives the patient's sex as ${s} ${at(nf)}, but the visit was entered for a ${entered} patient.`, tf: said };
  }
  if (nf.key === "name" && nf.value) {
    const want = visit.patient.name.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const got = nf.value.toLowerCase().split(/[\s,]+/).filter((w) => w.length > 1);
    if (want.length && got.length && !got.some((w) => want.includes(w))) return { text: `The note names the patient "${nf.value}" ${at(nf)}, but this visit is for ${visit.patient.name}.`, tf: said };
  }
  return undefined;
}

/** Facts on each note line and turn, for highlighting. */
export function factsByLine(facts: Fact[]): Map<string, Fact[]> {
  const m = new Map<string, Fact[]>();
  for (const f of facts) m.set(f.line, [...(m.get(f.line) ?? []), f]);
  return m;
}

export type { Turn };
