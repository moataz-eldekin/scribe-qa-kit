import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { isDemoMode, MAX_NOTE_CHARS, MAX_TRANSCRIPT_CHARS, MAX_UPLOAD_BYTES } from "@/lib/config";
import { todayIso } from "@/lib/dates";
import { errorResponse } from "@/lib/http";
import { parseNote, parseTranscript } from "@/lib/parse";
import { loadSample } from "@/lib/samples";
import { getProvider, saveVisit } from "@/lib/store";
import type { Visit } from "@/lib/types";

const day = (v: unknown) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
};

/**
 * POST /api/visits: add one visit to check (providers only).
 *   JSON {sample: "<slug>"}                         loads a sample visit from test-data/visits/
 *   JSON {transcript, note, patientName, age?, sex?, title?, visitDate?, scribe?}   pasted text
 *   multipart: transcriptFile and/or noteFile (.txt, .vtt, .json, .md) + the same fields
 * The transcript is split into turns and the note into lines here. Nothing is sent to Sully until the
 * provider presses Check the note.
 */
export async function POST(request: Request) {
  const user = await requireApiUser("provider");
  if (user instanceof NextResponse) return user;
  const provider = await getProvider(user.id);
  if (!provider) return errorResponse({ title: "Not allowed", message: "Only providers can add visits." }, 403);

  let fields: Record<string, unknown> = {};
  let transcript = "";
  let note = "";
  let sourceName = "";
  let sample: string | undefined;
  const type = request.headers.get("content-type") ?? "";

  try {
    if (type.includes("multipart/form-data")) {
      const form = await request.formData();
      fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
      transcript = String(fields.transcript ?? "");
      note = String(fields.note ?? "");
      const names: string[] = [];
      for (const [field, set] of [["transcriptFile", (s: string) => (transcript = s)], ["noteFile", (s: string) => (note = s)]] as const) {
        const f = form.get(field);
        if (f && typeof f !== "string" && f.size > 0) {
          if (f.size > MAX_UPLOAD_BYTES) return errorResponse({ title: "File too large", message: `Files can be at most ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` });
          if (!/\.(txt|vtt|json|md|markdown)$/i.test(f.name)) return errorResponse({ title: "Use a text file", message: "Transcripts and notes can be .txt, .vtt, .json or .md files. Paste anything else as text." });
          set(await f.text());
          names.push(f.name);
        }
      }
      sourceName = names.length ? names.join(" + ").slice(0, 160) : "Pasted text";
    } else {
      fields = ((await request.json().catch(() => null)) as Record<string, unknown>) ?? {};
      if (typeof fields.sample === "string") {
        const loaded = await loadSample(fields.sample);
        if (!loaded) return errorResponse({ title: "Not found", message: "That sample visit does not exist." }, 404);
        const v = loaded.visit;
        fields = { patientName: v.patient.name, age: v.patient.age, sex: v.patient.sex, title: v.visit.setting, visitDate: v.visit.date, scribe: v.scribe };
        transcript = loaded.transcript;
        note = loaded.note;
        sample = v.slug;
        sourceName = `Sample visit: ${v.title}`;
      } else {
        transcript = String(fields.transcript ?? "");
        note = String(fields.note ?? "");
        sourceName = "Pasted text";
      }
    }
  } catch (err) {
    return errorResponse({ title: "Could not read the file", message: err instanceof Error ? err.message : String(err) });
  }

  transcript = transcript.replace(/\r\n/g, "\n").trim();
  note = note.replace(/\r\n/g, "\n").trim();
  if (transcript.length > MAX_TRANSCRIPT_CHARS) return errorResponse({ title: "Too long", message: `The transcript can be at most ${MAX_TRANSCRIPT_CHARS.toLocaleString()} characters.` });
  if (note.length > MAX_NOTE_CHARS) return errorResponse({ title: "Too long", message: `The note can be at most ${MAX_NOTE_CHARS.toLocaleString()} characters.` });
  const name = String(fields.patientName ?? "").trim().slice(0, 120);
  if (!name) return errorResponse({ title: "Check the form", message: "Add the patient's name. The note's name, age and sex are checked against it." });
  const turns = parseTranscript(transcript, name);
  if (turns.length < 2) return errorResponse({ title: "Check the transcript", message: 'The transcript needs at least two turns, one per line with the speaker first ("Dr. Rivera: How are you?"), or a WebVTT or JSON transcript.' });
  const lines = parseNote(note);
  if (lines.filter((l) => !l.heading).length < 2) return errorResponse({ title: "Check the note", message: "Paste the note to check (at least two sentences)." });

  const now = new Date().toISOString();
  const visitDay = day(fields.visitDate) ?? todayIso();
  if (visitDay > todayIso()) return errorResponse({ title: "Check the form", message: "The visit date cannot be in the future." });
  const ageNum = Number(fields.age);
  const visit: Visit = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    demo: isDemoMode(),
    provider: { id: provider.id, name: provider.name, credentials: provider.credentials, specialty: provider.specialty },
    patient: { name, age: fields.age !== undefined && fields.age !== "" && Number.isInteger(ageNum) && ageNum >= 0 && ageNum < 130 ? ageNum : undefined, sex: String(fields.sex ?? "").trim().slice(0, 20) || undefined },
    title: String(fields.title ?? "").trim().slice(0, 120) || "Visit",
    visitDate: visitDay,
    scribe: String(fields.scribe ?? "").trim().slice(0, 80) || "Not named",
    transcriptText: transcript,
    noteText: note,
    turns,
    lines,
    sample,
    sourceName,
    read: { status: "idle" },
    calls: [],
  };
  await saveVisit(visit);
  return NextResponse.json({ id: visit.id }, { status: 201 });
}
