// Shared types used by the server and the browser.

export type Credential = "MD" | "DO" | "NP" | "PA" | "RN" | "Other";

/** admin manages accounts; provider adds visit documents and works the worklist. */
export type Role = "admin" | "provider";

export type ProviderProfile = {
  credentials: Credential;
  specialty: string;
  npi?: string;
};

/** A logged-in account as the app sees it (never includes the password hash). */
export type User = {
  id: string;
  role: Role;
  email: string;
  name: string;
  createdAt: string;
} & Partial<ProviderProfile>;

/** A provider account: a user with a profile. */
export type Provider = User & ProviderProfile & { role: "provider" };

/** What is saved in data/accounts.json. */
export type StoredAccount = User & { passwordHash: string };

/** A friendly error that is safe to show in the UI. */
export type AppError = {
  title: string;
  message: string;
  status?: number | null;
  code?: string;
  requestId?: string;
};

/** One request made to Sully, recorded for the developer panel. */
export type ApiCall = {
  id: string;
  label: string;
  method: string;
  path: string;
  requestHeaders: Record<string, string>;
  requestBody?: string; // truncated for display
  status: number | null;
  ok: boolean;
  latencyMs: number;
  requestId?: string;
  responsePreview?: string;
  error?: string;
  curl: string;
  demo: boolean;
  note?: string;
  usage?: { promptTokens: number; completionTokens: number };
  at: string;
};

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

// ---------- The transcript and the note ----------

/** Who spoke a turn. Plain code reads it from the speaker label ("Dr. Rivera", "Patient", "Mother"). */
export type SpeakerRole = "clinician" | "patient" | "family" | "interpreter" | "other";

/** One turn of the visit conversation. `T12` = the 12th turn. */
export type Turn = {
  id: string;
  n: number;
  /** The label as written ("Dr. Rivera", "Patient", "Speaker 2"). */
  speaker: string;
  role: SpeakerRole;
  text: string;
  /** Seconds from the start, when the transcript gives a time. */
  start?: number;
};

/** One line of the note: a sentence, a list item or a heading. `N5` = the 5th line. */
export type NoteLine = {
  id: string;
  n: number;
  /** The section it sits under ("HPI", "Assessment and Plan"), or "" before the first heading. */
  section: string;
  text: string;
  heading?: boolean;
};

// ---------- Facts ----------

/**
 * medication  a medicine the patient takes now, with dose and how often
 * allergy     an allergy or a reaction to a medicine or food
 * problem     a diagnosis or condition
 * symptom     a symptom the patient has or denies
 * exam        a physical exam finding
 * vital       blood pressure, pulse, temperature, weight, oxygen
 * result      a lab or imaging result
 * procedure   a procedure or vaccine done before or today
 * plan        what happens next: a medicine started, changed or stopped, a test, a referral, a follow-up, an instruction
 * history     past history: past illness, surgery, family history
 * social      smoking, alcohol, drugs, work, living situation
 * identity    the patient's name, age or sex
 */
export type FactKind = "medication" | "allergy" | "problem" | "symptom" | "exam" | "vital" | "result" | "procedure" | "plan" | "history" | "social" | "identity";

/** present = has it, takes it, will do it; absent = denies it, does not have it; uncertain = maybe, rule out; stopped = no longer takes or has it. */
export type FactStatus = "present" | "absent" | "uncertain" | "stopped";

/** One fact on one line of the note or one turn of the transcript. `NF3` = 3rd note fact, `TF7` = 7th transcript fact. */
export type Fact = {
  id: string;
  side: "note" | "transcript";
  /** The note line (N5) or transcript turn (T12) it is on. */
  line: string;
  kind: FactKind;
  /** As Text to JSON gave it ("lisinopril", "left knee pain"). */
  subject: string;
  /** Plain code: the matching key (lowercase, synonyms and brand names mapped, side words removed). */
  key: string;
  value: string | null;
  /** Plain code: the numbers in the value. */
  numbers: number[];
  /** Plain code: how often, normalized ("1/day", "2/day", "as needed"). */
  freq: string | null;
  laterality: "left" | "right" | "both" | null;
  status: FactStatus;
  /** Whose fact: the patient's, a family member's (family history), or someone else's. */
  about: "patient" | "family" | "other";
  quote: string | null;
  /** True when the quote was found word for word on its line. */
  found: boolean;
  /** Transcript facts: the role of whoever said it. */
  role?: SpeakerRole;
};

// ---------- Flags ----------

/**
 * invented  a fact in the note that no one said in the visit
 * conflict  the note and the visit disagree (dose, how often, side, has or denies, whose fact, a later correction, identity)
 * missed    something said in the visit that the note leaves out
 */
export type FlagKind = "invented" | "conflict" | "missed";
export type ConflictField = "value" | "frequency" | "side" | "status" | "about" | "corrected" | "identity";
export type Severity = "high" | "medium" | "low";

/** What M1 decided about one flag, after plain code checked it. */
export type FlagReview = {
  /** real = the error stands; not_real = the note is right after all. */
  verdict: "real" | "not_real";
  /** covered = the note says it in other words; paraphrase = the transcript says it in other words; from_chart = it comes from the record, not the talk (vitals, prior results); not_clinical = small talk with no place in a note. */
  why: "covered" | "paraphrase" | "from_chart" | "not_clinical" | null;
  reason: string;
  turns: string[];
  lines: string[];
  /** A corrected note sentence, for invented and conflict flags. Dropped if it fails a check. */
  fix: string | null;
  /** m1 = M1's verdict passed the checks; kept = M1's verdict failed a check, so plain code's flag stands. */
  source: "m1" | "kept";
};

/** What the reviewer decided. */
export type FlagDecision = { action: "confirm" | "dismiss"; note: string; by: string; at: string };

/** A problem plain code found. `F3` = the 3rd one. */
export type Flag = {
  id: string;
  kind: FlagKind;
  field?: ConflictField;
  severity: Severity;
  /** The kind of fact the flag is about. */
  factKind: FactKind;
  subject: string;
  /** What is wrong, in plain words. Written by plain code. */
  text: string;
  noteFacts: string[];
  transcriptFacts: string[];
  lines: string[];
  turns: string[];
  review?: FlagReview;
  /** open = counts in the score; cleared = M1 showed the note is right (the reviewer can still confirm it). */
  state: "open" | "cleared";
  decision?: FlagDecision;
};

export type Tally = { high: number; medium: number; low: number };

export type Score = {
  noteFacts: number;
  /** Note facts that match what was said. */
  supported: number;
  invented: Tally;
  conflict: Tally;
  missed: Tally;
  cleared: number;
  /** fix = at least one open high flag (or one the reviewer confirmed); check = medium flags only; pass = no open high or medium flags. */
  verdict: "pass" | "check" | "fix";
};

export type CheckId = "verdict" | "cited" | "quote" | "high" | "fix_numbers" | "fix_words" | "reason";
export type Issue = { check: CheckId; text: string; flag?: string; noRewrite?: boolean };
export type CheckResult = { id: CheckId; label: string; pass: boolean; detail: string };

export type ReadInfo = { turns: number; lines: number; noteFacts: number; transcriptFacts: number; flags: number; open: number };

export type Step<T> = {
  status: "idle" | "running" | "done" | "error";
  startedAt?: string;
  finishedAt?: string;
  progress?: string;
  result?: T;
  error?: AppError;
};

export type Qa = {
  facts: Fact[];
  /** Note fact id -> the transcript facts plain code matched it to. */
  matches: Record<string, string[]>;
  flags: Flag[];
  score: Score;
  checks: CheckResult[];
  issues: Issue[];
  /** 1 = M1's first try passed, 2 = after the one rewrite, 0 = no M1 call. */
  attempts: number;
  /** M1's JSON for the kept attempt (the eval saves it to replay the sample in demo mode). */
  source?: unknown;
  /** Raw Text to JSON output per chunk, cached by chunk hash. */
  chunks: Record<string, unknown>;
  key: string;
  at: string;
};

// ---------- Visits ----------

export type Visit = {
  id: string;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
  provider: Pick<Provider, "id" | "name" | "credentials" | "specialty">;
  /** The patient as staff entered them: the note's name, age and sex are checked against this. */
  patient: { name: string; age?: number; sex?: string };
  title: string;
  visitDate: string;
  /** Which scribe or person wrote the note ("Scribe A", "Dr. Rivera"), for the report and CSV. */
  scribe: string;
  transcriptText: string;
  noteText: string;
  turns: Turn[];
  lines: NoteLine[];
  sample?: string;
  sourceName: string;
  qa?: Qa;
  /** Checking: Text to JSON, plain code, then M1's recheck. */
  read: Step<ReadInfo>;
  /** Set when the reviewer signs off the check. */
  signed?: { by: string; at: string };
  calls: ApiCall[];
};
