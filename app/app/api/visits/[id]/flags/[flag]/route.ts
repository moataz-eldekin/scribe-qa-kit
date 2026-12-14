import { NextResponse } from "next/server";
import { requireVisitAccess } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { setDecision } from "@/lib/pipeline";

/**
 * POST /api/visits/[id]/flags/[flag]: the reviewer's decision on one flag.
 *   {action: "confirm" | "dismiss", note?}   or   {action: null} to undo
 */
export async function POST(request: Request, ctx: RouteContext<"/api/visits/[id]/flags/[flag]">) {
  const { id, flag } = await ctx.params;
  const access = await requireVisitAccess(id, true);
  if (access instanceof NextResponse) return access;
  if (!access.visit.qa?.flags.some((f) => f.id === flag)) return errorResponse({ title: "Not found", message: "That flag does not exist." }, 404);
  const body = ((await request.json().catch(() => null)) as { action?: unknown; note?: unknown }) ?? {};
  if (body.action !== null && body.action !== "confirm" && body.action !== "dismiss") return errorResponse({ title: "Check the request", message: 'action must be "confirm", "dismiss" or null.' });
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (body.action === "dismiss" && !note && access.visit.qa.flags.find((f) => f.id === flag)?.severity === "high" && access.visit.qa.flags.find((f) => f.id === flag)?.state === "open") {
    return errorResponse({ title: "Say why", message: "Dismissing a high flag needs a short note saying why the note is right." });
  }
  const visit = await setDecision(id, flag, body.action === null ? null : { action: body.action, note, by: access.user.name });
  return NextResponse.json({ visit });
}
