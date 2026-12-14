import path from "node:path";

/** Local JSON store for accounts, visits, page images and API call logs (gitignored). */
export const DATA_DIR = path.join(process.cwd(), "data");

/** Sample visits shipped with the kit. */
export const TEST_DATA_DIR = path.join(process.cwd(), "test-data");

/** Size limits for what is pasted or uploaded. */
export const MAX_TRANSCRIPT_CHARS = 120_000;
export const MAX_NOTE_CHARS = 30_000;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/**
 * Text to JSON accepts up to 50,000 characters per request, but a long text with many facts can run past the
 * gateway's time limit (a 524 after about 125 seconds). The note and the transcript are sent in chunks of whole
 * lines up to this size ($0.05 each).
 */
export const CHUNK_CHARS = 6_000;
/** How many chunks are read at the same time. */
export const PARALLEL_CHUNKS = 6;

/** At most this many flags go to M1 for a recheck (the rest keep plain code's flag). */
/** A transcript this short is shown whole to M1 for flags that say something was never said. */
export const WHOLE_VISIT_CHARS = 16000;
/** A note this short is shown whole to M1 for flags that say the note leaves something out. */
export const WHOLE_NOTE_CHARS = 8000;
export const MAX_RECHECK = 40;

export type SullyConfig = {
  accountId: string;
  apiKey: string;
  baseUrl: string;
  demo: boolean;
};

/** Reads Sully settings from .env.local. Without an API key the app runs in demo mode. */
export function getSullyConfig(): SullyConfig {
  const apiKey = (process.env.SULLY_API_KEY ?? "").trim();
  const accountId = (process.env.SULLY_ACCOUNT_ID ?? "").trim();
  const baseUrl = ((process.env.SULLY_API_BASE_URL ?? "").trim() || "https://api.sully.ai").replace(/\/+$/, "");
  return { accountId, apiKey, baseUrl, demo: apiKey === "" };
}

export function isDemoMode(): boolean {
  return getSullyConfig().demo;
}
