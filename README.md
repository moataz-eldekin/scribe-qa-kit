# Scribe QA Kit

An open-source app that checks a visit note against the visit it came from. Give it the transcript of the visit and the note a scribe (a person or an AI scribe) wrote from it. It matches every fact in the note to what was said and flags three kinds of error: what the note says that nobody said, what the note gets wrong (a dose, how often, a side, has or denies, the patient's or a family member's, a dose corrected later in the visit, the patient's age), and what was said that the note leaves out. Built on the [Sully API](https://sully.ai/api). [Sully Text to JSON](https://docs.sully.ai/text-to-json.md) reads every clinical fact on both sides with the exact words. Plain code matches the facts and raises every flag. [Sully M1](https://docs.sully.ai/sully-m1.md) rechecks each flag against the whole visit and writes the fix, and plain code checks every answer. The provider confirms or dismisses each flag, signs the check, and prints the report. The home page scores every scribe across checks.

**Try it:** [live demo](https://sullybuild.vercel.app/scribe-qa) (capped at about 60 live Sully requests a day; after that the sample visits replay a recorded run), [video walkthrough](https://youtu.be/H8Zl3vH5g0E).

<p>
  <img src="docs/screenshots/visit.png" alt="One check: the flags on the left, the note and the visit on the right, with the flagged line and the turn it contradicts highlighted" width="820">
</p>

## What it does

1. **Load the visit.** Paste or upload the transcript (plain lines with who spoke, WebVTT, or JSON turns) and the note (Markdown or text), or pick one of 8 sample visits. Enter who wrote the note. Plain code numbers every turn of the conversation (T1, T2 ...) with who spoke, and every line of the note (N1, N2 ...) under its section.
2. **Read every fact.** Text to JSON reads the visit and the note in chunks of about 6,000 characters. It returns every clinical fact: its kind (medicine, allergy, problem, symptom, exam, vital sign, result, procedure, plan, history, social, identity), the subject, the value, how often, the side, whether it is present, denied, uncertain or stopped, whether it is about the patient or a family member, and the exact words. Plain code checks every quote against its turn or line.
3. **Match the note to the visit.** Plain code keys every subject through [`config/terms.json`](app/config/terms.json) (94 groups of synonyms, brand and generic names, plus word stems), so "NKDA" and "no known drug allergies", or "wheeze" and "wheezing", land on the same fact. Then it compares each note fact with what was said about the same thing:
   - **Not said in the visit:** a note fact with nothing behind it in the conversation ("Positive Lachman test" when no test was mentioned)
   - **Contradicts the visit:** a different number or dose, how often ("twice daily" for "once a day"), the side ("right knee" for "my left knee"), has or denies ("reports chest pain" for "no chest pain"), the patient's or a family member's ("history of breast cancer" for her mother's), a value corrected later in the visit ("500 mg" when the patient corrected it to 1000), the patient's name, age or sex, or a duration ("for 3 days" for "about ten days")
   - **Left out of the note:** a medicine, allergy, plan, finding or symptom said in the visit and missing from the note. Things said in the same turn are one flag.
4. **Set the severity** in plain code. High: a wrong or missing medicine, allergy or plan, an invented finding, a wrong side, an identity or family mix-up, a value corrected later. Medium: a symptom or problem, a finding left out. Low: a denied symptom, a suspected diagnosis in the assessment, a plan the clinician ruled out ("I won't use amoxicillin").
5. **Recheck every flag.** M1 gets each flag with the note line and the turns behind it, plus the whole visit for a "not said" flag (up to 16,000 characters) and the whole note for a "left out" flag (up to 8,000 characters). It answers real or not real. A flag is cleared only for a named reason: the note says it in other words, the visit says the same thing in other words, it comes from the record and not the conversation (a vital sign, a result, a known diagnosis), or it was small talk. For a real flag it writes the fix: the line rewritten, the invented part removed, or the sentence to add. Plain code checks every answer: it may cite only the lines and turns it was shown, the reason must fit the kind of flag, a missed medicine, allergy or plan is never small talk, an identity flag always stands, and every number in the fix must appear in a line or turn shown. If a check fails, M1 gets one rewrite with the exact problems. An answer that still fails is dropped and plain code's flag stands.
6. **Decide, sign, report.** Click a flag to see its note line and the turns behind it highlighted. Confirm it or dismiss it (a high flag needs a reason to dismiss). Sign once every open flag has a decision. The report prints the verdict (matches the visit, check before signing, fix before signing), every flag that stands with its lines and fix, and every flag the recheck cleared with the reason. The home page scores each scribe across checks, and **Download CSV** exports every check.

**Built to be trusted.** Every flag is raised by plain code from facts whose words were found in the transcript or the note. M1 can only clear a flag for a named reason that plain code checks, so a flag it cannot explain stays. The provider decides every flag.

**Built for developers.** Every Sully request is logged with latency, status, request ID, cost and a copyable curl. Demo mode runs without keys.

<p>
  <img src="docs/screenshots/home.png" alt="The home page: each scribe's score across checks, and every check with its verdict" width="820">
</p>

<p>
  <img src="docs/screenshots/report.png" alt="The printable report for one check" width="520">
</p>

## Two ways to use it

**1. Run this app**

```bash
git clone https://github.com/moataz-eldekin/scribe-qa-kit
cd scribe-qa-kit/app
cp .env.example .env.local   # add your Sully keys, or leave empty for demo mode
npm install
npm run dev
```

Open http://localhost:3000, log in as `dr.rivera@example.com` / `change-me`, click **New check** and pick a sample visit. Change the default passwords first.

**2. Build it yourself with one prompt**

[`BUILD_PROMPT.md`](BUILD_PROMPT.md) is a single prompt for an AI coding agent (Claude Code, Cursor, Codex) that rebuilds this app from an empty folder, including the sample visits, their answer keys and the eval it must pass.

## How one check runs

| Step | What runs | Where |
|---|---|---|
| Parse | Plain code: the transcript into turns with who spoke, the note into sections and lines | [`app/lib/parse.ts`](app/lib/parse.ts) |
| Read | **Sully Text to JSON** (`POST /v1/utils/text-to-json`): every fact on both sides with its kind, value, side, status, whose it is and the exact words. Cached by chunk. | [`app/lib/extract.ts`](app/lib/extract.ts) |
| Match | Plain code: subject keys, synonyms and stems, then every flag with its severity | [`app/lib/match.ts`](app/lib/match.ts), [`app/lib/terms.ts`](app/lib/terms.ts) |
| Recheck | **Sully M1** (`POST /openai/v1/chat/completions`, JSON output): real or not real for each flag, the reason, the fix | [`app/lib/review.ts`](app/lib/review.ts) |
| Check | Plain code: lines cited, reason allowed for the flag, numbers in the fix, identity flags | [`app/lib/review.ts`](app/lib/review.ts) |
| Rewrite | **Sully M1** once more with the exact problems, only if a check fails; an answer that still fails is dropped and the flag stands | [`app/lib/pipeline.ts`](app/lib/pipeline.ts) |
| Score, decide, report | Plain code: verdict, decisions, sign-off, report, CSV | [`app/lib/score.ts`](app/lib/score.ts) |

## How well it works

Eight synthetic visits in [`app/test-data/visits/`](app/test-data/visits/), each a full conversation and a note. Six notes carry two planted errors each; two are correct notes that must pass with no flag left standing. Each has an answer key: every planted error with its note line, and the facts the note got right that must not be flagged.

| Visit | What is planted |
|---|---|
| Blood pressure follow-up | Lisinopril 40 mg "once a day" written as twice daily; the patient's ibuprofen for back pain most days and the advice to use acetaminophen left out |
| Knee pain | The left knee written as the right in the history; a positive Lachman test no one did |
| Sinus infection | A penicillin allergy written as NKDA; about ten days of symptoms written as 3 |
| Shortness of breath | "No chest pain" written as reports chest pain; the 2-week follow-up left out |
| Diabetes follow-up | Metformin 500 mg kept after the patient corrected it to 1000; her mother's breast cancer written as her own |
| Cough | A 54-year-old written as 45; a 20 pack-year smoking history no one mentioned |
| Asthma check | None: a correct note full of abbreviations |
| Child's ear infection | None: a correct note where the mother answers for her son |

[`app/scripts/eval.py`](app/scripts/eval.py) runs all eight through the app against the live API. A second M1 call (the judge) reads the visit and says whether each suggested fix is supported. A visit passes when every planted error has a flag that stands (on the planted line when the answer key gives one), no high or medium flag stands that matches no planted error, nothing on the must-not list is flagged, and the judge finds no unsupported fix. Latest results (December 14, 2026, nothing cached):

| Visit | Caught | False alarms | Flags raised (cleared by the recheck) | Verdict | Judge: unsupported fixes |
|---|---|---|---|---|---|
| Blood pressure follow-up | 2/2 | 0 | 8 (5) | Fix before signing | 0 of 3 |
| Knee pain | 2/2 | 0 | 5 (2) | Fix before signing | 0 of 2 |
| Sinus infection | 2/2 | 0 | 8 (6) | Fix before signing | 0 of 2 |
| Shortness of breath | 2/2 | 0 | 9 (7) | Fix before signing | 0 of 2 |
| Diabetes follow-up | 2/2 | 0 | 6 (4) | Fix before signing | 0 of 2 |
| Cough | 2/2 | 0 | 8 (6) | Fix before signing | 0 of 1 |
| Asthma check | 0/0 | 0 | 9 (9) | Matches the visit | 0 of 0 |
| Child's ear infection | 0/0 | 0 | 10 (10) | Matches the visit | 0 of 0 |

8 of 8 visits pass: 12 of 12 planted errors caught, no false alarm, nothing on the must-not lists flagged, and both correct notes cleared. One low flag matched no planted error (the clinician's "Nothing on the exam suggests a tear" left out); low flags are counted, not failed. The run before it, also with nothing cached, gave the same 8 of 8. The recheck cleared 49 of the 63 flags plain code raised, and the judge found no unsupported fix in 12. Demo mode replays this run. A cold check costs about $0.11 a visit: two Text to JSON requests ($0.10) and about a cent of M1. Rechecking a visit whose facts are cached costs only M1.

Full output: [`app/eval/RESULTS.md`](app/eval/RESULTS.md). The same team wrote the visits and their answer keys, so this is a smoke test, not validation.

What testing fixed along the way:

- **Home readings "corrected" by the office reading.** The home blood pressures and the office reading were read as one value corrected later in the visit, twice for one line. A vital sign or result is now never a "corrected later" flag (both readings can be right), and two flags on one line with the same problem are one flag.
- **"Fever above 104" read as a wrong value.** The follow-up fact held only "48 to 72 hours", so 104 looked made up. The note's numbers are now checked against the whole turn they were said in.
- **"Three times daily" read as once a day.** The frequency parser now reads "three times a day", "3 times per day" and similar.
- **"The right one is fine" made the left knee a side error.** Plain code now compares the side only against facts that agree on has or denies, and skips it when the note also has the same thing on the other side.
- **Every line under the HPI inherited "right".** Text to JSON carried the side over from the sentence before ("Mild swelling by evening" after "right knee pain"), which raised false side flags. A side now counts only when the line or turn itself names one. The screenshot caught this; the eval had counted the extra flags toward the planted error, so it now requires the flag on the planted line.
- **A swapped side read as has or denies.** "Right knee pain" in the note against "the right one is fine" in the visit is now reported as the side swap it is.
- **Synonyms and plurals.** "Wheeze" and "wheezing", "stuffy nose" and "nasal congestion", "eardrum" and "TMs", "bacterial sinus infection" and "sinusitis" did not match. The terms file grew, and subjects are now matched on word stems.
- **"Type 2 diabetes" raised three flags.** Invented flags on the same subject are now one flag, and so are things left out in the same turn.
- **M1 saw too little to clear a flag.** With only the nearest turns it could not see that "hypertension" or "BMP" was said elsewhere. It now gets the whole visit and the whole note when they fit, and the prompt says standard clinical names count as the same thing.
- **A duration the visit said only once.** "This sinus thing for about ten days" was read as its own fact, so "for 3 days" in the note had nothing to compare with. Plain code now checks a note's duration against any duration said in the same turn.
- **"7.4, down from 8.1" read as a wrong value.** The note's numbers are now checked against every number said about the same thing.
- **Low-stakes lines as medium flags.** A plan the clinician ruled out and a suspected diagnosis in the assessment are now low.
- **"NKDA" read as a heading.** An all-caps line is a heading only with 2 to 5 words and no digits.

## Repo layout

| Path | What it is |
|---|---|
| [`app/`](app/) | The Next.js app (home with the scribe scores, the check screen, the printable report, API routes) |
| [`app/config/terms.json`](app/config/terms.json) | The synonyms plain code matches on: conditions, symptoms, exam terms, tests, brand and generic medicine names, and the generic words it ignores |
| [`app/lib/`](app/lib/) | Parsing, the Sully client, the Text to JSON read, matching, M1's recheck and its checks, scoring and the store |
| [`app/test-data/visits/`](app/test-data/visits/) | Eight synthetic visits with notes, answer keys and recorded demo runs |
| [`app/scripts/eval.py`](app/scripts/eval.py) | The live eval with the M1 judge |
| [`BUILD_PROMPT.md`](BUILD_PROMPT.md) | One prompt to rebuild it, plus the checklist before real patient data |

## Before real patient data

This is a working starting point, not a finished clinical product. Sign a BAA with Sully (self-serve in the [dashboard](https://dashboard.api.sully.ai)) and with every other vendor that touches patient data, add your specialty's terms to `config/terms.json`, have your clinical leads review the severity rules, pull transcripts and notes from your scribe tool and EHR instead of pasting them, and use a real database. The full checklist is in [Part 2 of BUILD_PROMPT.md](BUILD_PROMPT.md#before-real-patients-use-it).

A note that passes can still be wrong about something no one said aloud. The provider reads the note and signs it. The app is not medical advice.

## Related

- [Clinical Transcription Kit](https://github.com/moataz-eldekin/clinical-transcription-kit): a visit recording turned into a transcript with who spoke
- [Chart Q&A Kit](https://github.com/moataz-eldekin/chart-qa-kit): questions about a chart answered with the page behind every answer
- [Order and Follow-up Extraction Kit](https://github.com/moataz-eldekin/order-followup-kit): every order and follow-up in a visit on one worklist
- More kits: [sully.ai/build](https://www.sully.ai/build)

## License

MIT. See [LICENSE](LICENSE). The sample visits are synthetic and written for this kit.
