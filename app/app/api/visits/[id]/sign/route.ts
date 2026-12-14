import { NextResponse } from "next/server";
import { requireVisitAccess } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { signCheck } from "@/lib/pipeline";

/** POST /api/visits/[id]/sign: the reviewer signs the check. Every open flag needs a decision first. */
export async function POST(_request: Request, ctx: RouteContext<"/api/visits/[id]/sign">) {
  const access = await requireVisitAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  const qa = access.visit.qa;
  if (!qa) return errorResponse({ title: "Nothing to sign", message: "Check the note first." }, 409);
  const left = qa.flags.filter((f) => f.state === "open" && !f.decision);
  if (left.length) return errorResponse({ title: "Decide every flag", message: `${left.length} open flag${left.length === 1 ? " has" : "s have"} no decision yet: ${left.slice(0, 6).map((f) => f.id).join(", ")}${left.length > 6 ? " ..." : ""}.` }, 409);
  return NextResponse.json({ visit: await signCheck(access.visit.id, access.user.name) });
}
