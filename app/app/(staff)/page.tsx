import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Download, FileStack } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { PageHeading } from "@/components/ui/Card";
import { requirePageUser } from "@/lib/auth";
import { formatDay, STATUS_LABELS, undecided, visitStatus } from "@/lib/format";
import { sum, VERDICT_LABELS } from "@/lib/score";
import { listVisits, listProviders } from "@/lib/store";
import type { Visit } from "@/lib/types";

export default async function HomePage() {
  await connection();
  const user = await requirePageUser();
  const isAdmin = user.role === "admin";
  const all = await listVisits();
  // Providers see only their own; the admin sees everyone's (read only).
  const visits = isAdmin ? all : all.filter((v) => v.provider.id === user.id);
  const activeIds = new Set((await listProviders()).map((p) => p.id));

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-6 pt-10 pb-12 md:flex-row md:items-end md:justify-between">
        <PageHeading before={isAdmin ? "All checks," : "Check the"} highlight={isAdmin ? "read only" : "scribe"}>
          Add a visit&apos;s transcript and the note a scribe wrote from it. Every fact in the note is matched to what was said, and anything the note invented, contradicts or left out is flagged with the words from the visit. You confirm or dismiss each flag and sign the check.
        </PageHeading>
        {isAdmin ? null : <ButtonLink href="/visits/new">New check</ButtonLink>}
      </section>

      <section className="bg-cream">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-6 py-12">
          {visits.length === 0 ? (
            <EmptyState isAdmin={isAdmin} />
          ) : (
            <>
              <ByScribe visits={visits} />
              <VisitList visits={visits} activeIds={activeIds} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** One row per scribe: notes checked, flags per note, how many matched the visit. For a QA lead. */
function ByScribe({ visits }: { visits: Visit[] }) {
  const checked = visits.filter((v) => v.qa);
  const rows = new Map<string, Visit[]>();
  for (const v of checked) rows.set(v.scribe, [...(rows.get(v.scribe) ?? []), v]);
  return (
    <section aria-labelledby="scribe-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="scribe-title" className="text-[24px] font-medium tracking-[-0.02em]">
          By scribe
        </h2>
        {checked.length ? (
          <a href="/api/visits/export" download className={buttonClass("secondary", "sm")}>
            <Download aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            Download CSV
          </a>
        ) : null}
      </div>
      {checked.length === 0 ? (
        <p className="text-[14px] text-graphite">No note checked yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-[16px] border border-fog bg-paper">
          <table className="w-full text-left text-[14px]">
            <thead className="text-graphite">
              <tr className="border-b border-fog">
                <th className="px-5 py-3 font-medium">Who wrote the note</th>
                <th className="px-5 py-3 font-medium">Notes checked</th>
                <th className="px-5 py-3 font-medium">Match the visit</th>
                <th className="px-5 py-3 font-medium">High flags per note</th>
                <th className="px-5 py-3 font-medium">Not said · Contradicts · Left out</th>
              </tr>
            </thead>
            <tbody>
              {[...rows.entries()].map(([scribe, list]) => {
                const s = list.map((v) => v.qa!.score);
                const high = s.reduce((n, x) => n + x.invented.high + x.conflict.high + x.missed.high, 0);
                return (
                  <tr key={scribe} className="border-b border-fog last:border-0">
                    <td className="px-5 py-3 font-medium">{scribe}</td>
                    <td className="px-5 py-3">{list.length}</td>
                    <td className="px-5 py-3">{s.filter((x) => x.verdict === "pass").length}</td>
                    <td className="px-5 py-3">{(high / list.length).toFixed(1)}</td>
                    <td className="px-5 py-3">
                      {s.reduce((n, x) => n + sum(x.invented), 0)} · {s.reduce((n, x) => n + sum(x.conflict), 0)} · {s.reduce((n, x) => n + sum(x.missed), 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function VisitList({ visits, activeIds }: { visits: Visit[]; activeIds: Set<string> }) {
  return (
    <section aria-labelledby="visits-title" className="flex flex-col gap-3">
      <h2 id="visits-title" className="text-[24px] font-medium tracking-[-0.02em]">
        Visits
      </h2>
      <ul className="flex flex-col gap-3" aria-label="Visits">
        {visits.map((v) => {
          const status = visitStatus(v);
          const left = undecided(v);
          const score = v.read.status === "done" ? v.qa?.score : undefined;
          return (
            <li key={v.id}>
              <Link
                href={`/visits/${v.id}`}
                className="group grid grid-cols-1 gap-3 rounded-[16px] border border-fog bg-paper p-5 hover:border-silver md:grid-cols-[1.4fr_1fr_1.6fr_auto] md:items-center md:gap-6 md:px-6"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-[16px] font-medium">{v.patient.name}</span>
                  <span className="text-[14px] text-graphite">
                    {v.title} · {formatDay(v.visitDate)} · note by {v.scribe}
                  </span>
                </div>
                <div className="flex flex-col gap-1 text-[14px]">
                  <span>{v.provider.name}</span>
                  <span className="text-graphite">{activeIds.has(v.provider.id) ? v.provider.specialty : "Former provider"}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="outline">{STATUS_LABELS[status]}</Badge>
                  {score ? <Badge tone={score.verdict === "pass" ? "outline" : "sky"}>{VERDICT_LABELS[score.verdict]}</Badge> : null}
                  {score ? (
                    <Badge tone="outline">
                      {score.supported} of {score.noteFacts} facts match
                    </Badge>
                  ) : null}
                  {left ? <Badge tone="sky">{left} to decide</Badge> : null}
                  {v.demo ? <Badge>Demo</Badge> : null}
                </div>
                <ArrowRight aria-hidden className="hidden h-5 w-5 text-graphite transition group-hover:translate-x-0.5 md:block" strokeWidth={1.5} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EmptyState({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[16px] bg-paper px-6 py-16 text-center">
      <FileStack aria-hidden className="h-8 w-8 text-graphite" strokeWidth={1.5} />
      <h2 className="text-[24px] font-medium tracking-[-0.02em]">No checks yet</h2>
      {isAdmin ? null : (
        <>
          <p className="max-w-md text-graphite">Start with one of the sample visits, or paste a transcript and a note of your own.</p>
          <ButtonLink href="/visits/new">Start one</ButtonLink>
        </>
      )}
    </div>
  );
}
