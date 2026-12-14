/** The score for one note, from the flags (plain code; the browser imports it too, so no Node modules). */
import type { Fact, Flag, Score, Severity, Tally } from "./types";

/** A flag counts when it is open and not dismissed, or when the reviewer confirmed it. */
export function counts(f: Flag): boolean {
  if (f.decision) return f.decision.action === "confirm";
  return f.state === "open";
}

export function scoreOf(facts: Fact[], flags: Flag[]): Score {
  const tally = (kind: Flag["kind"]): Tally => {
    const t: Tally = { high: 0, medium: 0, low: 0 };
    for (const f of flags) if (f.kind === kind && counts(f)) t[f.severity as Severity]++;
    return t;
  };
  const note = facts.filter((f) => f.side === "note");
  const badNoteFacts = new Set(flags.filter((f) => f.kind !== "missed" && counts(f)).flatMap((f) => f.noteFacts));
  const invented = tally("invented");
  const conflict = tally("conflict");
  const missed = tally("missed");
  const high = invented.high + conflict.high + missed.high;
  const medium = invented.medium + conflict.medium + missed.medium;
  return {
    noteFacts: note.length,
    supported: note.filter((f) => !badNoteFacts.has(f.id)).length,
    invented,
    conflict,
    missed,
    cleared: flags.filter((f) => !counts(f)).length,
    verdict: high ? "fix" : medium ? "check" : "pass",
  };
}

export const VERDICT_LABELS: Record<Score["verdict"], string> = {
  pass: "Matches the visit",
  check: "Check before signing",
  fix: "Fix before signing",
};

export const sum = (t: Tally) => t.high + t.medium + t.low;
