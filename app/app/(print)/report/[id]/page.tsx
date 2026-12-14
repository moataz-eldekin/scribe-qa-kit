import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PrintBar } from "@/components/visit/PrintBar";
import { canView, requirePageUser } from "@/lib/auth";
import { formatDate, formatDay } from "@/lib/format";
import { flagTitle, SEVERITY_LABELS, WHY_LABELS } from "@/lib/labels";
import { counts, sum, VERDICT_LABELS } from "@/lib/score";
import { getVisit } from "@/lib/store";
import type { Flag, Visit } from "@/lib/types";

/**
 * Print-ready QA report (Print, or Save as PDF in the print dialog): the verdict and score, every flag that
 * counts with the words from the note and the visit, the suggested fix and the reviewer's decision, then the
 * flags the recheck or the reviewer cleared, and the sign-off.
 */
export default async function ReportPage({ params }: PageProps<"/report/[id]">) {
  await connection();
  const user = await requirePageUser();
  const { id } = await params;
  const visit = await getVisit(id);
  if (!visit || !canView(user, visit) || !visit.qa) notFound();
  const qa = visit.qa;
  const s = qa.score;
  const standing = qa.flags.filter(counts);
  const cleared = qa.flags.filter((f) => !counts(f));
  const lineText = new Map(visit.lines.map((l) => [l.id, l.text]));
  const turnText = new Map(visit.turns.map((t) => [t.id, `${t.speaker}: ${t.text}`]));

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-6 px-6 py-10 print:max-w-none print:px-0 print:py-0">
      <PrintBar text={plainText(visit)} backHref={`/visits/${visit.id}`} />

      <section className="flex flex-col gap-3">
        <h1 className="font-serif text-[30px] tracking-[-0.02em]">Scribe QA report</h1>
        <dl className="grid grid-cols-[170px_1fr] gap-y-1 text-[14px]">
          <dt className="text-graphite">Patient</dt>
          <dd>
            {visit.patient.name}
            {visit.patient.age !== undefined ? `, ${visit.patient.age}` : ""}
            {visit.patient.sex ? `, ${visit.patient.sex}` : ""}
          </dd>
          <dt className="text-graphite">Visit</dt>
          <dd>
            {visit.title}, {formatDay(visit.visitDate)}, with {visit.provider.name}
          </dd>
          <dt className="text-graphite">Note written by</dt>
          <dd>{visit.scribe}</dd>
          <dt className="text-graphite">Checked</dt>
          <dd>
            {formatDate(qa.at)}, {visit.turns.length} turns and {visit.lines.filter((l) => !l.heading).length} note lines
          </dd>
          <dt className="text-graphite">Signed</dt>
          <dd>{visit.signed ? `${visit.signed.by}, ${formatDate(visit.signed.at)}` : "Not signed yet"}</dd>
        </dl>
      </section>

      <section className="grid grid-cols-4 gap-3 rounded-[12px] border border-fog p-4 text-[14px]">
        <div className="flex flex-col">
          <span className="text-graphite">Verdict</span>
          <span className="text-[18px] font-medium">{VERDICT_LABELS[s.verdict]}</span>
          <span className="text-graphite">
            {s.supported} of {s.noteFacts} note facts match
          </span>
        </div>
        {(
          [
            ["Not said in the visit", s.invented],
            ["Contradicts the visit", s.conflict],
            ["Left out of the note", s.missed],
          ] as const
        ).map(([label, t]) => (
          <div key={label} className="flex flex-col">
            <span className="text-graphite">{label}</span>
            <span className="text-[18px] font-medium">{sum(t)}</span>
            <span className="text-graphite">
              {t.high} high, {t.medium} medium, {t.low} low
            </span>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[20px] font-medium">Flags that stand ({standing.length})</h2>
        {standing.length ? null : <p className="text-[14px]">None. Every fact in the note matches what was said, and nothing important was left out.</p>}
        {standing.map((f) => (
          <FlagBlock key={f.id} f={f} lineText={lineText} turnText={turnText} />
        ))}
      </section>

      {cleared.length ? (
        <section className="flex flex-col gap-2 break-inside-avoid">
          <h2 className="text-[20px] font-medium">Cleared ({cleared.length})</h2>
          <ul className="flex flex-col gap-1.5 text-[14px]">
            {cleared.map((f) => (
              <li key={f.id}>
                <span className="font-mono text-[12px]">{f.id}</span> {flagTitle(f)}, {f.subject}:{" "}
                {f.decision?.action === "dismiss" ? `dismissed by ${f.decision.by}${f.decision.note ? ` ("${f.decision.note}")` : ""}` : f.review?.why ? `${WHY_LABELS[f.review.why]}. ${f.review.reason}` : f.review?.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="text-[12px] text-graphite">
        Facts were read by Sully Text to JSON, matched in plain code and rechecked by Sully M1; every flag cites the note line (N) and the visit turn (T) it rests on. A reviewer confirms or dismisses each flag. This report checks the note against the conversation only: values entered from the chart, such as vitals or prior results, are not in the conversation.
      </p>
    </div>
  );
}

function FlagBlock({ f, lineText, turnText }: { f: Flag; lineText: Map<string, string>; turnText: Map<string, string> }) {
  return (
    <div className="flex break-inside-avoid flex-col gap-1.5 border-t border-fog pt-3 text-[14px]">
      <p>
        <span className="font-mono text-[12px] font-semibold">{f.id}</span> <span className="font-medium">{SEVERITY_LABELS[f.severity]}</span> · {flagTitle(f)} · {f.subject}
        {f.decision ? ` · ${f.decision.action === "confirm" ? "confirmed" : "dismissed"} by ${f.decision.by}` : " · not decided yet"}
      </p>
      <p>{f.text}</p>
      {f.lines.map((l) => (
        <p key={l} className="border-l-2 border-ink pl-3">
          <span className="font-mono text-[11px] text-graphite">{l} note</span> {lineText.get(l)}
        </p>
      ))}
      {f.turns.map((t) => (
        <p key={t} className="border-l-2 border-sky pl-3">
          <span className="font-mono text-[11px] text-graphite">{t} visit</span> {turnText.get(t)}
        </p>
      ))}
      {f.review?.reason && f.review.source === "m1" ? <p className="text-graphite">Recheck: {f.review.reason}</p> : null}
      {f.review?.fix ? (
        <p>
          <span className="font-medium">{f.kind === "missed" ? "Add to the note:" : "Suggested fix:"}</span> {f.review.fix}
        </p>
      ) : null}
      {f.decision?.note ? <p className="text-graphite">Reviewer&apos;s note: {f.decision.note}</p> : null}
    </div>
  );
}

function plainText(v: Visit): string {
  const qa = v.qa!;
  const s = qa.score;
  const out = [
    `Scribe QA report: ${v.patient.name}, ${v.title}, ${v.visitDate}. Note by ${v.scribe}.`,
    `Verdict: ${VERDICT_LABELS[s.verdict]}. ${s.supported} of ${s.noteFacts} note facts match what was said.`,
    `Not said in the visit: ${sum(s.invented)}. Contradicts the visit: ${sum(s.conflict)}. Left out of the note: ${sum(s.missed)}.`,
    "",
  ];
  for (const f of qa.flags.filter(counts)) {
    out.push(`${f.id} ${SEVERITY_LABELS[f.severity]} · ${flagTitle(f)}: ${f.text}`);
    if (f.review?.fix) out.push(`  ${f.kind === "missed" ? "Add" : "Fix"}: ${f.review.fix}`);
  }
  return out.join("\n");
}
