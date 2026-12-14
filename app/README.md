# Scribe QA app

The Next.js app for the [Scribe QA Kit](../README.md).

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Without a Sully key the app runs in **demo mode**: the 8 sample visits replay a recorded live run (Text to JSON's facts and M1's recheck), and no Sully request is sent. Your own visits need keys.

| Variable | What it does |
|---|---|
| `SULLY_ACCOUNT_ID`, `SULLY_API_KEY` | Your Sully API credentials from [dashboard.api.sully.ai](https://dashboard.api.sully.ai). Leave the key empty for demo mode. |
| `SULLY_API_BASE_URL` | `https://api.sully.ai` |
| `SESSION_SECRET` | Signs the session cookie. Use `openssl rand -hex 32`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The admin account created on first run. |

The synonyms plain code uses to match the note's words to the visit's (conditions, symptoms, exam terms, tests, brand and generic medicine names) are in [`config/terms.json`](config/terms.json). Add your own specialty's terms.

## Logins

| Role | Default login | Can do |
|---|---|---|
| Admin | `admin@example.com` / `change-me` | Manage provider accounts, view every check (read only) |
| Provider | `dr.rivera@example.com` / `change-me` | Add a visit, run the check, confirm or dismiss each flag, sign, print, export CSV |

Change both passwords before anyone else can reach the app.

## Where things are

| Path | What it is |
|---|---|
| `lib/parse.ts` | The transcript (plain lines, WebVTT or JSON turns) into turns T1, T2 ... with who spoke; the note into sections and lines N1, N2 ... |
| `lib/extract.ts` | The Text to JSON schema (every fact with its kind, subject, value, side, has or denies, whose it is and the exact words) and the chunks |
| `lib/terms.ts` | Subject keys (synonyms, brand names, side words), word stems, how often, numbers |
| `lib/match.ts` | Plain code: matches each note fact to what was said and raises every flag (not said, contradicts, left out) with its severity |
| `lib/review.ts` | M1's recheck: the prompt, what it is shown for each flag, and the checks on its answer |
| `lib/pipeline.ts` | The run: read, match, recheck, the one rewrite; decisions and sign-off |
| `lib/score.ts` | The per-note score and verdict |
| `app/(print)/report/[id]` | The printable report |
| `app/api/visits/export` | The CSV across every check |
| `scripts/eval.py` | The live eval against `test-data/visits/*/expected.json` |

Records are stored as JSON under `data/` (gitignored). Use a real database before real patient data.
