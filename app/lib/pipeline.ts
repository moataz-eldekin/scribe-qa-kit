/**
 * The whole check for one visit:
 *   1. the transcript was split into turns and the note into lines when the visit was added (lib/parse.ts)
 *   2. Sully Text to JSON reads the note and the transcript into facts (cached per chunk)
 *   3. plain code matches every note fact to what was said and raises flags: invented, conflict, missed (lib/match.ts)
 *   4. Sully M1 rechecks the flags; plain code checks its answers; one rewrite; an answer that still fails is
 *      dropped and plain code's flag stands (lib/review.ts)
 *   5. the reviewer confirms or dismisses each flag and signs the check; the score and report follow
 *
 * Never runs twice at once, and never retries a billable request.
 */
import { isDemoMode, PARALLEL_CHUNKS } from "./config";
import { toAppError } from "./errors";
import { chunkVisit, extractChunk, FACT_SCHEMA, hashText, visitKey, type Chunk } from "./extract";
import { buildFacts, buildFlags } from "./match";
import { callReview, checkReviews, contextFor, RECHECK_LIMIT, reviewMessage, reviewRequest, rewriteMessage, systemPrompt } from "./review";
import { demoResults } from "./samples";
import { scoreOf } from "./score";
import { demoCall, SullyError, TEXT_TO_JSON_PATH, type ChatMessage } from "./sully";
import { getVisit, updateVisit } from "./store";
import type { ApiCall, Flag, FlagDecision, Issue, Qa, Visit } from "./types";

const STALE_MS = 10 * 60_000;

export type RunHooks = {
  /** Called before each billable call. Return false to stop (for example a daily cap). */
  allowCall?: () => Promise<boolean>;
};

function allower(demo: boolean, hooks: RunHooks) {
  const state = { limited: false };
  const allow = async () => {
    if (demo) return false;
    if (!hooks.allowCall) return true;
    const ok = await hooks.allowCall();
    if (!ok) state.limited = true;
    return ok;
  };
  return { allow, state };
}

/** Marks the run as started. Returns false if one is already in progress. */
export async function claimRead(id: string): Promise<boolean> {
  let claimed = false;
  await updateVisit(id, (v) => {
    const running = v.read.status === "running" && v.read.startedAt && Date.now() - new Date(v.read.startedAt).getTime() < STALE_MS;
    if (running) return;
    v.read = { ...v.read, status: "running", startedAt: new Date().toISOString(), finishedAt: undefined, error: undefined, progress: "Reading the note and the transcript" };
    claimed = true;
  });
  return claimed;
}

/** The key M1's recorded reviews are saved under: the flags it was asked about. */
export function reviewKey(flags: Flag[]): string {
  return hashText(flags.map((f) => `${f.id}:${f.kind}:${f.field ?? ""}:${f.lines.join("+")}:${f.turns.join("+")}`).join("|"));
}

export async function runRead(id: string, hooks: RunHooks = {}): Promise<Visit | undefined> {
  const start = await getVisit(id);
  if (!start) return undefined;
  const demo = isDemoMode();
  const recorded = await demoResults(start.sample);
  const calls: ApiCall[] = [];
  const { allow, state } = allower(demo, hooks);

  try {
    // Demo mode has a recorded run only for the sample visits; never score a visit it cannot read.
    if (demo && !recorded && !start.qa?.chunks) {
      throw Object.assign(new Error("demo"), {
        appError: { title: "Demo mode checks only the sample visits", message: "There are no Sully keys in .env.local, so nothing was read and nothing was scored. Add your keys to check your own transcript and note." },
      });
    }
    // Read the note and the transcript, chunk by chunk. Cached chunks cost nothing.
    const chunks = chunkVisit(start.lines, start.turns);
    const cache: Record<string, unknown> = { ...(start.qa?.chunks ?? {}) };
    const todo = chunks.filter((c) => cache[c.key] === undefined);
    let doneCount = chunks.length - todo.length;
    const progress = async () => updateVisit(id, (v) => void (v.read.progress = `Reading the note and the transcript: ${doneCount} of ${chunks.length} part${chunks.length === 1 ? "" : "s"} done`));
    if (todo.length) await progress();

    const readOne = async (chunk: Chunk) => {
      const body = { text: chunk.text, schema: FACT_SCHEMA };
      const rec = recorded?.chunks[chunk.key];
      if (await allow()) {
        try {
          const r = await extractChunk(chunk);
          cache[chunk.key] = r.raw;
          calls.push(r.call);
        } catch (err) {
          if (err instanceof SullyError) calls.push(err.call);
          throw err;
        }
      } else if (rec !== undefined) {
        cache[chunk.key] = rec;
        calls.push(recordedCall(chunk.label, body, { data: rec }, TEXT_TO_JSON_PATH, demo));
      } else if (state.limited) {
        throw limitError();
      } else {
        cache[chunk.key] = { facts: [] };
        const call = demoCall(chunk.label, body, { data: {} }, TEXT_TO_JSON_PATH);
        call.note = "Demo mode: no recorded run for this text, so no facts were read. Add your Sully keys to read it.";
        calls.push(call);
      }
      doneCount++;
      await progress();
    };
    let failure: unknown;
    for (let i = 0; i < todo.length; i += PARALLEL_CHUNKS) {
      const results = await Promise.allSettled(todo.slice(i, i + PARALLEL_CHUNKS).map(readOne));
      failure = results.find((r) => r.status === "rejected")?.reason;
      if (failure) break;
    }
    if (todo.length) {
      await updateVisit(id, (v) => {
        v.qa = { ...(v.qa ?? emptyQa()), chunks: { ...cache } };
        v.calls.push(...calls.splice(0));
      });
    }
    if (failure) throw failure;

    // Plain code: facts, matches, flags.
    await updateVisit(id, (v) => void (v.read.progress = "Matching the note to the visit"));
    const fresh = (await getVisit(id))!;
    const facts = buildFacts(fresh, chunks.map((c) => ({ side: c.side, raw: cache[c.key] })));
    const { flags, matches } = buildFlags(fresh, facts, fresh.lines, fresh.turns);

    // M1: recheck the flags (the first RECHECK_LIMIT, most severe first).
    const ask = flags.slice(0, RECHECK_LIMIT);
    const contexts = ask.map((f) => contextFor(f, fresh.lines, fresh.turns, facts));
    let attempts = 0;
    let source: unknown;
    let checks: Qa["checks"] = [];
    let issues: Issue[] = [];
    if (ask.length) {
      await updateVisit(id, (v) => void (v.read.progress = `Rechecking ${ask.length} flag${ask.length === 1 ? "" : "s"}`));
      const messages: ChatMessage[] = [
        { role: "system", content: systemPrompt() },
        { role: "user", content: reviewMessage(contexts) },
      ];
      const replay = recorded?.reviews?.[reviewKey(ask)];
      let raw: unknown;
      if (await allow()) {
        const first = await callReview(messages, "Recheck the flags");
        calls.push(first.call);
        raw = first.raw;
        attempts = 1;
        const r = checkReviews(raw, contexts);
        const fixable = r.issues.filter((i) => !i.noRewrite);
        if (fixable.length && (await allow())) {
          const again = await callReview([...messages, { role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: rewriteMessage(fixable) }], "Recheck again");
          calls.push(again.call);
          raw = again.raw;
          attempts = 2;
        }
      } else if (replay !== undefined) {
        raw = replay;
        calls.push(recordedCall("Recheck the flags", reviewRequest(messages), { choices: [{ message: { content: JSON.stringify(replay) } }] }, undefined, demo));
      } else if (state.limited) {
        throw limitError();
      }
      if (raw !== undefined) {
        const r = checkReviews(raw, contexts);
        checks = r.checks;
        issues = r.issues;
        source = raw;
        for (const f of ask) {
          const rv = r.reviews.get(f.id);
          if (rv) {
            f.review = rv;
            if (rv.verdict === "not_real") f.state = "cleared";
          } else {
            // M1's answer failed a check (or was missing): plain code's flag stands.
            f.review = { verdict: "real", why: null, reason: "M1's recheck of this flag did not pass the app's checks, so plain code's flag stands. Read the lines and decide.", turns: [], lines: [], fix: null, source: "kept" };
          }
        }
      }
    }

    // Keep the reviewer's decisions on flags that are still there (same kind, lines and turns).
    const kept = new Map((fresh.qa?.flags ?? []).map((f) => [flagKey(f), f.decision]));
    for (const f of flags) {
      const d = kept.get(flagKey(f));
      if (d) f.decision = d;
    }

    const qa: Qa = {
      facts,
      matches,
      flags,
      score: scoreOf(facts, flags),
      checks,
      issues,
      attempts,
      source,
      chunks: Object.fromEntries(chunks.filter((c) => cache[c.key] !== undefined).map((c) => [c.key, cache[c.key]])),
      key: visitKey(chunks),
      at: new Date().toISOString(),
    };
    return await updateVisit(id, (v) => {
      v.qa = qa;
      if (v.signed && fresh.qa?.key !== qa.key) v.signed = undefined;
      v.read = {
        status: "done",
        startedAt: v.read.startedAt,
        finishedAt: new Date().toISOString(),
        result: { turns: v.turns.length, lines: v.lines.filter((l) => !l.heading).length, noteFacts: facts.filter((f) => f.side === "note").length, transcriptFacts: facts.filter((f) => f.side === "transcript").length, flags: flags.length, open: flags.filter((f) => f.state === "open").length },
      };
      v.calls.push(...calls.splice(0));
    });
  } catch (err) {
    return await updateVisit(id, (v) => {
      v.read = { ...v.read, status: "error", finishedAt: new Date().toISOString(), progress: undefined, error: toAppError(err) };
      v.calls.push(...calls.splice(0));
      if (err instanceof SullyError && !v.calls.some((x) => x.id === err.call.id)) v.calls.push(err.call);
    });
  }
}

const flagKey = (f: Flag) => `${f.kind}|${f.field ?? ""}|${f.lines.join("+")}|${f.turns.join("+")}`;

/** Saves the reviewer's decision on one flag. The check must be signed again after any change. */
export async function setDecision(id: string, flagId: string, decision: Omit<FlagDecision, "at"> | null): Promise<Visit | undefined> {
  return updateVisit(id, (v) => {
    const f = v.qa?.flags.find((x) => x.id === flagId);
    if (!f || !v.qa) return;
    if (decision) f.decision = { ...decision, note: decision.note.slice(0, 500), at: new Date().toISOString() };
    else delete f.decision;
    v.qa.score = scoreOf(v.qa.facts, v.qa.flags);
    v.signed = undefined;
  });
}

export async function signCheck(id: string, by: string): Promise<Visit | undefined> {
  return updateVisit(id, (v) => {
    if (!v.qa) return;
    v.signed = { by, at: new Date().toISOString() };
  });
}

function emptyQa(): Qa {
  return { facts: [], matches: {}, flags: [], score: scoreOf([], []), checks: [], issues: [], attempts: 0, chunks: {}, key: "", at: "" };
}

function recordedCall(label: string, body: unknown, response: unknown, path: string | undefined, demo: boolean): ApiCall {
  const call = demoCall(`${label}${demo ? "" : " (recorded)"}`, body, response, path);
  call.note = demo ? "Demo mode: this request was not sent. The response is a recorded live run." : "Today's live limit is used up, so this is a recorded live run. The request was not sent.";
  return call;
}
function limitError() {
  return new Error("Today's live limit for this demo is used up. Try a sample visit, which replays a recorded run, or come back tomorrow.");
}
