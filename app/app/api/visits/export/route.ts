import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { listVisits } from "@/lib/store";
import { VERDICT_LABELS } from "@/lib/score";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * GET /api/visits/export: one CSV row per checked visit, for a QA lead comparing notes and scribes.
 * Providers get their own visits; the admin gets everyone's. Counts are flags that count (open and not
 * dismissed, or confirmed by the reviewer).
 */
export async function GET() {
  const user = await requireApiUser();
  if (user instanceof NextResponse) return user;
  const visits = (await listVisits()).filter((v) => v.qa && (user.role === "admin" || v.provider.id === user.id));
  const head = ["visit_date", "title", "patient", "scribe", "provider", "note_facts", "supported", "invented_high", "invented_medium", "invented_low", "conflict_high", "conflict_medium", "conflict_low", "missed_high", "missed_medium", "missed_low", "flags_cleared", "verdict", "signed_by", "signed_at"];
  const rows = visits.map((v) => {
    const s = v.qa!.score;
    return [v.visitDate, v.title, v.patient.name, v.scribe, v.provider.name, s.noteFacts, s.supported, s.invented.high, s.invented.medium, s.invented.low, s.conflict.high, s.conflict.medium, s.conflict.low, s.missed.high, s.missed.medium, s.missed.low, s.cleared, VERDICT_LABELS[s.verdict], v.signed?.by ?? "", v.signed?.at ?? ""];
  });
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n";
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="scribe-qa-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
