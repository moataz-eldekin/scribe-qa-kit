/**
 * Step 1, in plain code: split the transcript into turns (T1, T2 ...) and the note into lines (N1, N2 ...).
 *
 * Transcripts can be:
 *   - plain text, one turn per line: "Dr. Rivera: How have you been?" (an optional [00:01:12] time first)
 *   - WebVTT captions with <v Speaker> tags
 *   - the JSON export of the Clinical transcription kit ({turns: [{role, start, text}]})
 * A line with no "Speaker:" label continues the turn before it.
 *
 * Notes are plain text or markdown. A heading ("HPI:", "## Plan", "ASSESSMENT") starts a section; "HPI: text"
 * on one line is a heading plus its first line. Every sentence and every list item is its own line, so a flag
 * can point at the exact words.
 */
import type { NoteLine, SpeakerRole, Turn } from "./types";

const CLINICIAN = /\b(dr\.?|doctor|clinician|physician|provider|np|pa|pa-c|nurse|rn|lpn|ma|md|do|scribe)\b/i;
const PATIENT = /\b(patient|pt)\b/i;
const FAMILY = /\b(mother|mom|mum|father|dad|wife|husband|spouse|partner|son|daughter|parent|caregiver|family|grandmother|grandfather|grandma|grandpa|sister|brother|aunt|uncle)\b/i;
const INTERPRETER = /\b(interpreter|translator)\b/i;

/** The role a speaker label implies. A label that is the patient's own name is the patient. */
export function roleFor(label: string, patientName = ""): SpeakerRole {
  const l = label.trim();
  if (INTERPRETER.test(l)) return "interpreter";
  if (FAMILY.test(l)) return "family";
  if (CLINICIAN.test(l)) return "clinician";
  if (PATIENT.test(l)) return "patient";
  const names = patientName.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (names.length && l.toLowerCase().split(/\s+/).some((w) => names.includes(w))) return "patient";
  return "other";
}

function clockToSeconds(s: string): number {
  return s.split(":").map(Number).reduce((a, b) => a * 60 + b, 0);
}

const LABELLED = /^\s*(?:\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?)\]?\s*[-–]?\s*)?([A-Za-z][A-Za-z0-9 .'()-]{0,32}?)\s*:\s+(.+)$/;

export function parseTranscript(raw: string, patientName = ""): Turn[] {
  const text = raw.replace(/\r\n/g, "\n").replace(/^﻿/, "").trim();
  let parts: Array<{ speaker: string; text: string; start?: number; role?: SpeakerRole }> = [];

  if (text.startsWith("{")) {
    try {
      const j = JSON.parse(text) as { turns?: Array<{ role?: string; speaker?: string | number; start?: number; text?: string }> };
      parts = (j.turns ?? []).filter((t) => t.text).map((t) => ({ speaker: String(t.role ?? `Speaker ${t.speaker ?? ""}`).trim(), text: String(t.text), start: typeof t.start === "number" ? t.start : undefined }));
    } catch {
      parts = [];
    }
  } else if (/^WEBVTT/.test(text)) {
    let start: number | undefined;
    for (const line of text.split("\n")) {
      const time = line.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?)\s+-->/);
      if (time) {
        start = clockToSeconds(time[1]);
        continue;
      }
      const v = line.match(/^<v\s+([^>]+)>(.*)$/);
      if (v) parts.push({ speaker: v[1].trim(), text: v[2].replace(/<\/v>$/, "").trim(), start });
      else if (line.trim() && !/^\d+$/.test(line.trim()) && parts.length && !line.startsWith("WEBVTT")) parts[parts.length - 1].text += ` ${line.trim()}`;
    }
  } else {
    let seenLabel = false;
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      const m = line.match(LABELLED);
      if (m && m[2].split(/\s+/).length <= 4) {
        seenLabel = true;
        parts.push({ speaker: m[2].trim(), text: m[3].trim(), start: m[1] ? clockToSeconds(m[1]) : undefined });
      } else if (seenLabel && parts.length) {
        parts[parts.length - 1].text += ` ${line.trim()}`;
      }
    }
  }

  // Merge back-to-back turns by the same speaker (caption cues split one turn into many).
  const merged: typeof parts = [];
  for (const p of parts) {
    const last = merged[merged.length - 1];
    if (last && last.speaker === p.speaker) last.text += ` ${p.text}`;
    else merged.push({ ...p });
  }
  return merged.map((p, i) => ({
    id: `T${i + 1}`,
    n: i + 1,
    speaker: p.speaker,
    role: roleFor(p.speaker, patientName),
    text: p.text.replace(/\s+/g, " ").trim(),
    start: p.start,
  }));
}

const ABBREV = /\b(Dr|Mr|Mrs|Ms|St|vs|approx|e\.g|i\.e|etc|No|Pt|pt|mg|mL|ml|mcg|tab|tabs|cap|q|qd|bid|tid|qid|prn|hr|hrs|min|wk|wks|mo|mos|yr|yrs|y\.o|Jr|Sr)\.(?=\s)/g;

/** Sentences in a line. Abbreviations and decimals do not end a sentence. */
function sentences(line: string): string[] {
  const guarded = line.replace(ABBREV, (m) => m.replace(".", "\u0000"));
  return guarded
    .split(/(?<=[.!?])\s+(?=[A-Z0-9("])/)
    .map((s) => s.replace(/\u0000/g, ".").trim())
    .filter((s) => s.length > 1);
}

const HEADING_ONLY = /^(?:#{1,6}\s*)?\**([A-Za-z][A-Za-z0-9 /&,()-]{1,48}?)\**\s*:?\s*\**$/;
const HEADING_INLINE = /^\**([A-Z][A-Za-z /&()-]{1,40}?)\**\s*:\s*\**\s*(.+)$/;
const KNOWN = /^(cc|chief complaint|hpi|history of present illness|history|subjective|objective|assessment|plan|assessment and plan|a\/p|ros|review of systems|pmh|past medical history|psh|surgical history|fh|family history|sh|social history|medications|current medications|meds|allergies|vitals|vital signs|exam|physical exam|pe|labs|results|data|impression|follow[- ]?up|instructions|patient instructions|disposition|orders|procedures?|immunizations|problem list|interval history|reason for visit|counseling)$/i;

function isHeadingWord(s: string): boolean {
  const t = s.trim().replace(/\*+/g, "");
  // An unknown all-caps line is a heading only with two or more words ("NKDA" alone is a note line).
  return KNOWN.test(t) || (t === t.toUpperCase() && /[A-Z]{2}/.test(t) && !/\d/.test(t) && t.split(/\s+/).length >= 2 && t.split(/\s+/).length <= 5);
}

export function parseNote(raw: string): NoteLine[] {
  const out: NoteLine[] = [];
  let section = "";
  const push = (text: string, heading = false) => {
    const clean = text.replace(/\*\*/g, "").trim();
    if (!clean) return;
    out.push({ id: `N${out.length + 1}`, n: out.length + 1, section, text: clean, heading: heading || undefined });
  };
  for (let line of raw.replace(/\r\n/g, "\n").split("\n")) {
    line = line.trim();
    if (!line || /^[-=_*]{3,}$/.test(line)) continue;
    const md = line.match(/^#{1,6}\s+(.+)$/);
    const only = line.match(HEADING_ONLY);
    if (md || (only && (line.endsWith(":") || isHeadingWord(only[1])))) {
      section = (md ? md[1] : only![1]).replace(/[*:]/g, "").trim();
      push(section, true);
      continue;
    }
    const inline = line.match(HEADING_INLINE);
    if (inline && isHeadingWord(inline[1])) {
      section = inline[1].trim();
      push(section, true);
      line = inline[2];
    }
    const item = line.replace(/^(?:[-*•]|\d{1,2}[.)])\s+/, "");
    for (const s of sentences(item)) push(s);
  }
  return out;
}
