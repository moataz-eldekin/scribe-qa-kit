/**
 * Sample visits in test-data/visits/<slug>/:
 *   visit.json         title, description, patient, visit date and which scribe wrote the note
 *   transcript.txt     the visit conversation, one turn per line ("Dr. Rivera: ...")
 *   note.md            the note to check, with the errors the sample was built to test
 *   expected.json      the errors planted in the note (and the facts that must not be flagged)
 *   demo-results.json  a recorded live run (Text to JSON per chunk and M1's recheck), replayed
 *                      in demo mode and when the live cap is used up
 *
 * All synthetic. No real patient data.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { TEST_DATA_DIR } from "./config";

export type SampleVisit = {
  slug: string;
  title: string;
  description: string;
  patient: { name: string; age?: number; sex?: string };
  visit: { date: string; setting: string };
  scribe: string;
  /** What the sample was built to catch, in a few words, for the sample picker. */
  tests: string;
};

export type DemoResults = {
  /** Raw Text to JSON output per chunk, keyed by the chunk's hash. */
  chunks: Record<string, unknown>;
  /** A live run's M1 reviews JSON, keyed by reviewKey(flags). */
  reviews: Record<string, unknown>;
};

const DIR = path.join(TEST_DATA_DIR, "visits");
const SAFE = /^[a-z0-9-]+$/;

export async function listSamples(): Promise<SampleVisit[]> {
  let slugs: string[] = [];
  try {
    slugs = await fs.readdir(DIR);
  } catch {
    return [];
  }
  const out: SampleVisit[] = [];
  for (const slug of slugs.filter((s) => SAFE.test(s)).sort()) {
    try {
      out.push({ ...JSON.parse(await fs.readFile(path.join(DIR, slug, "visit.json"), "utf8")), slug });
    } catch {
      // not a sample folder
    }
  }
  return out;
}

export async function loadSample(slug: string): Promise<{ visit: SampleVisit; transcript: string; note: string } | undefined> {
  if (!SAFE.test(slug)) return undefined;
  try {
    const dir = path.join(DIR, slug);
    const visit = { ...JSON.parse(await fs.readFile(path.join(dir, "visit.json"), "utf8")), slug } as SampleVisit;
    return { visit, transcript: await fs.readFile(path.join(dir, "transcript.txt"), "utf8"), note: await fs.readFile(path.join(dir, "note.md"), "utf8") };
  } catch {
    return undefined;
  }
}

export async function demoResults(slug: string | undefined): Promise<DemoResults | undefined> {
  if (!slug || !SAFE.test(slug)) return undefined;
  try {
    const r = JSON.parse(await fs.readFile(path.join(DIR, slug, "demo-results.json"), "utf8")) as Partial<DemoResults>;
    return { chunks: r.chunks ?? {}, reviews: r.reviews ?? {} };
  } catch {
    return undefined;
  }
}
