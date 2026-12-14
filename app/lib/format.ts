import type { Visit } from "./types";

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "2026-08-14" -> "Aug 14, 2026" (no time zone shift). */
export function formatDay(day: string): string {
  const m = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return day;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "2026-08-14" -> "August 14, 2026". */
export function longDay(day: string): string {
  const m = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return day;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export type VisitStatus = "new" | "working" | "review" | "signed" | "error";

export function visitStatus(v: Pick<Visit, "read" | "signed">): VisitStatus {
  if (v.read.status === "running") return "working";
  if (v.read.status === "error") return "error";
  if (v.read.status !== "done") return "new";
  return v.signed ? "signed" : "review";
}

export const STATUS_LABELS: Record<VisitStatus, string> = {
  new: "Not checked yet",
  working: "Checking",
  review: "Ready to review",
  signed: "Check signed",
  error: "Needs attention",
};

/** Open flags with no decision yet. */
export function undecided(v: Pick<Visit, "qa">): number {
  return (v.qa?.flags ?? []).filter((f) => f.state === "open" && !f.decision).length;
}
