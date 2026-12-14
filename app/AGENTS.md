# Notes for coding agents

- Read `../README.md` and `README.md` first. The Sully docs this app follows are in `docs-sully/`.
- Every Sully request is billable. Never retry one automatically. Text to JSON results are cached per chunk, by the hash of the schema and the chunk's text (`lib/extract.ts`, `lib/pipeline.ts`).
- Keep each Text to JSON chunk small (`CHUNK_CHARS` in `lib/config.ts`). A long chunk with many facts runs past the gateway's time limit (a 524 after about 125 seconds).
- Which note fact matches which thing said, and every flag with its severity, are plain code (`lib/match.ts`, `lib/terms.ts`, `config/terms.json`). M1 only rechecks the flags plain code raised; it never adds one.
- M1 is shown, for each flag, the note lines and turns involved and the ones most like it. The whole transcript is shown once only for "not said in the visit" flags, and the whole note only for "left out" flags, within the limits in `lib/config.ts`.
- Plain code checks every recheck answer (`checkReviews` in `lib/review.ts`): cited ids were shown, the reason fits the kind of flag, identity flags are never cleared, numbers in a fix were said. A failed answer gets one rewrite; one that still fails leaves plain code's flag standing.
- The app never edits the note and gives no medical advice. A person confirms or dismisses each flag and signs.
- Code the browser imports (`lib/labels.ts`, `lib/format.ts`, `lib/score.ts`) must not import Node modules.
- In development, restart the dev server after editing files under `lib/` or `config/`: it can keep old code cached.
