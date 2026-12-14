import { after, NextResponse } from "next/server";
import { requireVisitAccess } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { claimRead, runRead } from "@/lib/pipeline";
import { getVisit } from "@/lib/store";

export const maxDuration = 300;

/**
 * POST /api/visits/[id]/read: check the note. Text to JSON reads the note and the transcript (once per
 * chunk, cached), plain code matches the facts and raises the flags, M1 rechecks the flags. Returns at once;
 * the page polls GET /api/visits/[id].
 * Owner only. A second request while one is running gets 409.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/visits/[id]/read">) {
  const access = await requireVisitAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  if (!(await claimRead(access.visit.id))) return errorResponse({ title: "Already running", message: "This visit is already being checked." }, 409);
  after(() => runRead(access.visit.id));
  return NextResponse.json({ visit: await getVisit(access.visit.id) });
}
