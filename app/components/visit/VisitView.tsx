"use client";

import { Check, ExternalLink, LoaderCircle, PenLine, Play, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, DemoBadge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Input } from "@/components/ui/Field";
import { api, asAppError, postJson } from "@/lib/client";
import { formatDate, formatDay, STATUS_LABELS, undecided, visitStatus } from "@/lib/format";
import { flagTitle, KIND_LABELS, ROLE_LABELS, SEVERITY_LABELS, WHY_LABELS } from "@/lib/labels";
import { findQuote } from "@/lib/quote";
import { counts, sum, VERDICT_LABELS } from "@/lib/score";
import type { AppError, Fact, Flag, NoteLine, Turn, Visit } from "@/lib/types";
import { ApiCallsPanel } from "./ApiCallsPanel";

type VisitResponse = { visit: Visit };
const TEXT_TO_JSON_PRICE = 0.05;

export function VisitView({ initialVisit, readOnly, formerProvider, chunkCount, demo }: { initialVisit: Visit; readOnly: boolean; formerProvider: boolean; chunkCount: number; demo: boolean }) {
  const router = useRouter();
  const [visit, setVisit] = useState(initialVisit);
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"open" | "cleared" | "all">("open");

  const running = visit.read.status === "running";
  const qa = visit.qa;
  const done = visit.read.status === "done" && Boolean(qa);
  const status = visitStatus(visit);
  const flags = qa?.flags ?? [];
  const factById = useMemo(() => new Map((qa?.facts ?? []).map((f) => [f.id, f])), [qa]);
  const sel = flags.find((f) => f.id === selected);
  const left = undecided(visit);
  const cached = Boolean(qa?.key);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      try {
        setVisit((await api<VisitResponse>(`/api/visits/${visit.id}`)).visit);
      } catch {
        // keep the last known state
      }
    }, 2000);
    return () => clearInterval(t);
  }, [running, visit.id]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(asAppError(err));
    } finally {
      setBusy(false);
    }
  }

  const run = () => act(async () => setVisit((await postJson<VisitResponse>(`/api/visits/${visit.id}/read`, {})).visit));
  const remove = () =>
    act(async () => {
      if (!window.confirm("Delete this visit and its check? This cannot be undone.")) return;
      await api(`/api/visits/${visit.id}`, { method: "DELETE" });
      router.push("/");
      router.refresh();
    });
  const decide = (id: string, action: "confirm" | "dismiss" | null, note = "") => act(async () => setVisit((await postJson<VisitResponse>(`/api/visits/${visit.id}/flags/${id}`, { action, note })).visit));
  const sign = () => act(async () => setVisit((await postJson<VisitResponse>(`/api/visits/${visit.id}/sign`, {})).visit));

  const firstName = visit.patient.name.split(" ")[0];
  const calls = visit.calls.filter((c) => !c.demo);
  const okCalls = calls.filter((c) => c.ok);
  const tokens = calls.reduce((n, c) => n + (c.usage ? c.usage.promptTokens + c.usage.completionTokens : 0), 0);
  const spent = okCalls.filter((c) => c.path.includes("text-to-json")).length * TEXT_TO_JSON_PRICE + okCalls.reduce((n, c) => n + (c.usage ? (c.usage.promptTokens * 1.5 + c.usage.completionTokens * 4.6) / 1_000_000 : 0), 0);
  const shown = flags.filter((f) => (tab === "open" ? f.state === "open" : tab === "cleared" ? f.state === "cleared" : true));
  const tabs: Array<[typeof tab, string]> = [
    ["open", `Open · ${flags.filter((f) => f.state === "open").length}`],
    ["cleared", `Cleared by the recheck · ${flags.filter((f) => f.state === "cleared").length}`],
    ["all", `All · ${flags.length}`],
  ];

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-[1320px] flex-col gap-5 px-6 pt-10 pb-10">
        <p className="text-[14px] text-graphite">
          {visit.title} · {visit.sourceName}
        </p>
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h1 className="font-serif text-[40px] leading-[1.1] tracking-[-0.03em] md:text-[48px]">
            Check {firstName}&apos;s <span className="text-sky">note</span>
          </h1>
          <div className="flex flex-wrap gap-2">
            {done ? (
              <Link href={`/report/${visit.id}`} target="_blank" className={buttonClass("secondary", "sm")}>
                <ExternalLink aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                Report and PDF
              </Link>
            ) : null}
            {readOnly ? null : (
              <Button variant="secondary" size="sm" onClick={remove} disabled={busy || running}>
                <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                Delete
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={status === "signed" ? "sky" : "outline"}>{STATUS_LABELS[status]}</Badge>
          <Badge tone="outline">Visit {formatDay(visit.visitDate)}</Badge>
          <Badge tone="outline">Note by {visit.scribe}</Badge>
          <Badge tone="outline">{visit.turns.length} turns</Badge>
          <Badge tone="outline">{visit.lines.filter((l) => !l.heading).length} note lines</Badge>
          {visit.patient.age !== undefined ? <Badge tone="outline">Age {visit.patient.age}</Badge> : null}
          {visit.patient.sex ? <Badge tone="outline">{visit.patient.sex}</Badge> : null}
          <Badge tone="outline">Provider: {visit.provider.name}</Badge>
          {formerProvider ? <Badge>Former provider</Badge> : null}
          {readOnly ? <Badge tone="outline">Read only</Badge> : null}
          {visit.demo ? <DemoBadge /> : null}
        </div>
      </section>

      <section className="bg-cream">
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-6 py-10">
          {!readOnly && !done && !running ? (
            <div className="flex flex-col gap-4 rounded-[16px] border border-ink bg-paper p-6 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-col gap-1">
                <h2 className="text-[20px] font-medium">Check the note</h2>
                <p className="text-[14px] text-graphite">Text to JSON reads every fact in the note and every fact said in the visit. Plain code matches them and flags what the note invented, contradicts or left out. M1 rechecks each flag, citing the lines it read. You confirm or dismiss each one.</p>
              </div>
              <div className="flex flex-col gap-1 md:items-end">
                <Button onClick={run} disabled={busy}>
                  {visit.read.status === "error" ? <RotateCcw aria-hidden className="h-4 w-4" strokeWidth={1.5} /> : <Play aria-hidden className="h-4 w-4" strokeWidth={1.5} />}
                  {visit.read.status === "error" ? "Try again" : "Check the note"}
                </Button>
                <span className="text-[12px] text-graphite">
                  {visit.demo ? "Demo mode: nothing is sent." : cached ? "Already read: only M1 is paid." : `About $${(chunkCount * TEXT_TO_JSON_PRICE + 0.01).toFixed(2)}: ${chunkCount} Text to JSON request${chunkCount === 1 ? "" : "s"} and one M1 recheck.`}
                </span>
              </div>
            </div>
          ) : null}

          {running ? (
            <div role="status" className="flex items-center gap-3 rounded-[16px] border border-fog bg-paper p-6">
              <LoaderCircle aria-hidden className="h-5 w-5 animate-spin" strokeWidth={1.5} />
              <div className="flex flex-col">
                <span className="font-medium">{visit.read.progress ?? "Working"}...</span>
                <span className="text-[14px] text-graphite">Text to JSON reads the note and the transcript in parallel, plain code matches the facts, then M1 rechecks the flags. Usually 20 to 40 seconds.</span>
              </div>
            </div>
          ) : null}
          {visit.read.status === "error" && visit.read.error ? <ErrorNotice error={visit.read.error} /> : null}
          {error ? <ErrorNotice error={error} /> : null}

          {done ? <ScoreCard visit={visit} /> : null}

          {done ? (
            <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
              <div className="flex min-w-0 flex-col gap-6">
                <div className="flex flex-col gap-4 rounded-[16px] border border-ink bg-paper p-6 md:p-8">
                  <div className="flex flex-col gap-1">
                    <h2 className="text-[20px] font-medium">Flags</h2>
                    <p className="text-[14px] text-graphite">Plain code raised each flag and wrote its first line. M1 rechecked it against the lines shown; plain code checked M1&apos;s answer. Pick a flag to see its lines in the note and the visit.</p>
                  </div>
                  <div role="tablist" aria-label="Which flags" className="flex w-fit flex-wrap gap-1 rounded-[24px] border border-fog p-1">
                    {tabs.map(([t, label]) => (
                      <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-[14px] ${tab === t ? "bg-ink font-medium text-paper" : "hover:bg-cream"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                  {shown.length ? null : <p className="text-[14px] text-graphite">{tab === "open" ? "No open flags: every fact in the note matches what was said, and nothing important was left out." : "None."}</p>}
                  {shown.map((f) => (
                    <FlagCard key={f.id} flag={f} active={selected === f.id} onPick={() => setSelected(selected === f.id ? null : f.id)} readOnly={readOnly} busy={busy} onDecide={(a, n) => decide(f.id, a, n)} />
                  ))}
                </div>

                <div className="flex flex-col gap-3 rounded-[16px] border border-ink bg-paper p-6 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-col gap-1">
                    <h2 className="text-[18px] font-medium">{visit.signed ? `Signed by ${visit.signed.by}` : "Sign the check"}</h2>
                    <p className="text-[14px] text-graphite">{visit.signed ? `${formatDate(visit.signed.at)}. Changing a decision clears the signature.` : left ? `${left} open flag${left === 1 ? "" : "s"} still need${left === 1 ? "s" : ""} a decision.` : "Every open flag has a decision."}</p>
                  </div>
                  {readOnly || visit.signed ? null : (
                    <Button onClick={sign} disabled={busy || left > 0}>
                      <PenLine aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                      Sign the check
                    </Button>
                  )}
                </div>

                {qa!.checks.length ? (
                  <details className="rounded-[16px] border border-fog bg-paper p-6">
                    <summary className="cursor-pointer text-[16px] font-medium">How M1&apos;s recheck was checked {qa!.attempts === 2 ? "(rewritten once)" : ""}</summary>
                    <ul className="mt-3 flex flex-col gap-1.5 text-[14px]">
                      {qa!.checks.map((c) => (
                        <li key={c.id} className="flex items-start gap-2">
                          {c.pass ? <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} /> : <X aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />}
                          <span>
                            <span className="font-medium">{c.label}.</span> {c.pass ? "Passed" : `${c.detail} The flag stands as plain code raised it.`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>

              <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-4">
                <NotePane lines={visit.lines} facts={qa!.facts} flags={flags} sel={sel} />
                <TranscriptPane turns={visit.turns} sel={sel} factById={factById} />
              </div>
            </div>
          ) : !running ? (
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <NotePane lines={visit.lines} facts={[]} flags={[]} />
              <TranscriptPane turns={visit.turns} factById={factById} />
            </div>
          ) : null}

          <ApiCallsPanel calls={visit.calls} />
          {calls.length ? (
            <p className="text-[14px] text-graphite">
              {calls.filter((c) => c.path.includes("text-to-json")).length} Text to JSON requests · {calls.filter((c) => c.path.includes("chat")).length} M1 calls
              {tokens ? ` · ${tokens.toLocaleString()} M1 tokens` : ""} · about ${spent.toFixed(3)} at list prices
            </p>
          ) : null}
          {demo && !visit.sample ? <p className="text-[14px] text-graphite">Demo mode only replays the sample visits. Add your Sully keys to check your own notes.</p> : null}
        </div>
      </section>
    </div>
  );
}

function ScoreCard({ visit }: { visit: Visit }) {
  const s = visit.qa!.score;
  const cells: Array<[string, { high: number; medium: number; low: number }]> = [
    ["Not said in the visit", s.invented],
    ["Contradicts the visit", s.conflict],
    ["Left out of the note", s.missed],
  ];
  return (
    <div className="grid gap-4 rounded-[16px] border border-fog bg-paper p-6 md:grid-cols-[1.2fr_1fr_1fr_1fr] md:p-8">
      <div className="flex flex-col gap-1">
        <span className="text-[14px] text-graphite">Verdict</span>
        <span className="font-serif text-[30px] leading-tight tracking-[-0.02em]">{VERDICT_LABELS[s.verdict]}</span>
        <span className="text-[14px] text-graphite">
          {s.supported} of {s.noteFacts} note facts match what was said{s.cleared ? ` · ${s.cleared} flag${s.cleared === 1 ? "" : "s"} cleared or dismissed` : ""}
        </span>
      </div>
      {cells.map(([label, t]) => (
        <div key={label} className="flex flex-col gap-1 border-fog md:border-l md:pl-4">
          <span className="text-[14px] text-graphite">{label}</span>
          <span className="text-[28px] font-medium">{sum(t)}</span>
          <span className="text-[12px] text-graphite">
            {t.high} high · {t.medium} medium · {t.low} low
          </span>
        </div>
      ))}
    </div>
  );
}

function SeverityBadge({ s }: { s: Flag["severity"] }) {
  return s === "high" ? <Badge className="!bg-ink !text-paper">High</Badge> : s === "medium" ? <Badge tone="sky">Medium</Badge> : <Badge tone="outline">{SEVERITY_LABELS.low}</Badge>;
}

function FlagCard({ flag: f, active, onPick, readOnly, busy, onDecide }: { flag: Flag; active: boolean; onPick: () => void; readOnly: boolean; busy: boolean; onDecide: (a: "confirm" | "dismiss" | null, note?: string) => void }) {
  const [note, setNote] = useState("");
  const r = f.review;
  return (
    <div id={f.id} className={`flex flex-col gap-2 rounded-[12px] border p-4 ${active ? "border-ink bg-sky/15" : "border-fog"} ${f.state === "cleared" && !f.decision ? "opacity-80" : ""}`}>
      <button type="button" onClick={onPick} className="flex flex-wrap items-center gap-2 text-left">
        <span className="font-mono text-[13px] font-semibold">{f.id}</span>
        <SeverityBadge s={f.severity} />
        <span className="text-[14px] font-medium">{flagTitle(f)}</span>
        <Badge tone="outline">{KIND_LABELS[f.factKind]}</Badge>
        {f.state === "cleared" ? <Badge tone="outline">Cleared by the recheck</Badge> : null}
        {f.decision ? <Badge tone={f.decision.action === "confirm" ? "sky" : "fog"}>{f.decision.action === "confirm" ? "Confirmed" : "Dismissed"}</Badge> : null}
      </button>
      <p className="text-[15px]">{f.text}</p>
      {r ? (
        <p className="rounded-[12px] bg-cream p-3 text-[14px]">
          <span className="font-medium">{r.source === "kept" ? "Recheck (did not pass the checks, so the flag stands): " : r.verdict === "not_real" ? `Recheck: ${r.why ? WHY_LABELS[r.why] : "not an error"}. ` : "Recheck: confirmed. "}</span>
          {r.reason}
        </p>
      ) : null}
      {r?.fix ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-fog p-3 text-[14px]">
          <span className="font-medium">{f.kind === "missed" ? "Add to the note:" : "Suggested fix:"}</span>
          <span className="flex-1">{r.fix}</span>
          <CopyButton text={r.fix} label="Copy" />
        </div>
      ) : null}
      {f.decision ? (
        <p className="text-[13px] text-graphite">
          {f.decision.action === "confirm" ? "Confirmed" : "Dismissed"} by {f.decision.by}, {formatDate(f.decision.at)}
          {f.decision.note ? `: "${f.decision.note}"` : ""}
          {readOnly ? null : (
            <button type="button" onClick={() => onDecide(null)} disabled={busy} className="ml-2 inline-flex items-center gap-1 underline">
              <Undo2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.5} /> Undo
            </button>
          )}
        </p>
      ) : readOnly ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={f.severity === "high" && f.state === "open" ? "Note (needed to dismiss)" : "Note (optional)"} aria-label={`Note for ${f.id}`} className="!w-auto flex-1 !py-1.5 text-[14px]" />
          <Button size="sm" onClick={() => onDecide("confirm", note)} disabled={busy}>
            <Check aria-hidden className="h-4 w-4" strokeWidth={1.5} /> Confirm
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onDecide("dismiss", note)} disabled={busy}>
            <X aria-hidden className="h-4 w-4" strokeWidth={1.5} /> Dismiss
          </Button>
        </div>
      )}
    </div>
  );
}

function Highlighted({ text, quotes }: { text: string; quotes: string[] }) {
  const spans = quotes
    .map((q) => findQuote(text, q))
    .filter((x): x is { start: number; end: number } => Boolean(x))
    .sort((a, b) => a.start - b.start);
  if (!spans.length) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let at = 0;
  spans.forEach((s, i) => {
    if (s.start < at) return;
    out.push(text.slice(at, s.start));
    out.push(
      <mark key={i} className="rounded-[3px] bg-sky/60 px-0.5 text-ink">
        {text.slice(s.start, s.end)}
      </mark>,
    );
    at = s.end;
  });
  out.push(text.slice(at));
  return <>{out}</>;
}

/** A pane with its heading above a scroll box; the selected line is scrolled to the middle of the box only (not the page). */
function Pane({ title, focus, children }: { title: string; focus?: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = focus ? document.getElementById(focus) : null;
    const b = box.current;
    if (!el || !b) return;
    const top = el.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop;
    b.scrollTo({ top: Math.max(0, top - b.clientHeight / 2 + el.clientHeight / 2), behavior: "smooth" });
  }, [focus]);
  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-fog bg-paper py-6">
      <h2 className="px-6 text-[18px] font-medium">{title}</h2>
      <div ref={box} className="flex max-h-[42vh] flex-col gap-1.5 overflow-y-auto px-6">
        {children}
      </div>
    </div>
  );
}

function NotePane({ lines, facts, flags, sel }: { lines: NoteLine[]; facts: Fact[]; flags: Flag[]; sel?: Flag }) {
  const flagged = new Map<string, Flag[]>();
  for (const f of flags) if (counts(f)) for (const l of f.lines) flagged.set(l, [...(flagged.get(l) ?? []), f]);
  const supported = new Set(facts.filter((f) => f.side === "note").map((f) => f.line));
  const reviewLines = new Set(sel?.review?.lines ?? []);
  const selQuotes = new Set(sel ? facts.filter((f) => sel.noteFacts.includes(f.id)).map((f) => f.quote ?? "") : []);
  const focusId = sel?.lines[0] ?? sel?.review?.lines[0];
  return (
    <Pane title="The note" focus={focusId ? `note-${focusId}` : undefined}>
      {lines.map((l) =>
        l.heading ? (
          <h3 key={l.id} className="mt-3 text-[13px] font-semibold tracking-[0.04em] text-graphite uppercase">
            {l.text}
          </h3>
        ) : (
          <p
            key={l.id}
            id={`note-${l.id}`}
            className={`flex gap-2 rounded-[6px] px-2 py-1 text-[15px] ${sel?.lines.includes(l.id) ? "bg-sky/30 ring-1 ring-ink" : reviewLines.has(l.id) ? "bg-sage/40" : flagged.has(l.id) ? "border-l-2 border-ink" : ""}`}
          >
            <span className="w-8 shrink-0 font-mono text-[11px] text-graphite">{l.id}</span>
            <span className="flex-1">
              {sel?.lines.includes(l.id) ? <Highlighted text={l.text} quotes={[...selQuotes]} /> : l.text}
              {supported.has(l.id) && !flagged.has(l.id) ? <span className="ml-1 text-[11px] text-graphite" title="Every fact on this line matches the visit">✓</span> : null}
            </span>
          </p>
        ),
      )}
    </Pane>
  );
}

function TranscriptPane({ turns, sel, factById }: { turns: Turn[]; sel?: Flag; factById: Map<string, Fact> }) {
  const own = new Set(sel?.turns ?? []);
  const cited = new Set(sel?.review?.turns ?? []);
  const quotes = (t: Turn) => (sel ? sel.transcriptFacts.map((id) => factById.get(id)).filter((f) => f?.line === t.id).map((f) => f!.quote ?? "") : []);
  const focusId = sel?.turns[0] ?? sel?.review?.turns[0];
  return (
    <Pane title="The visit" focus={focusId ? `turn-${focusId}` : undefined}>
      {turns.map((t) => (
        <p key={t.id} id={`turn-${t.id}`} className={`flex gap-2 rounded-[6px] px-2 py-1 text-[15px] ${own.has(t.id) ? "bg-sky/30 ring-1 ring-ink" : cited.has(t.id) ? "bg-sage/40" : ""}`}>
          <span className="w-8 shrink-0 font-mono text-[11px] text-graphite">{t.id}</span>
          <span className="flex-1">
            <span className="font-medium">{t.speaker}</span>
            {t.role !== "other" && !t.speaker.toLowerCase().includes(t.role) ? <span className="text-[12px] text-graphite"> ({ROLE_LABELS[t.role]})</span> : null}: <Highlighted text={t.text} quotes={quotes(t)} />
          </span>
        </p>
      ))}
    </Pane>
  );
}
