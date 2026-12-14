# Eval results

Run 2026-12-14 17:40. 8 of 8 visits pass.

- Planted errors caught (a flag that stands after the recheck): 12 of 12
- False alarms (high or medium flags that match no planted error): 0
- Flags on facts the note got right (must-not list): 0
- Low flags that match no planted error (counted, not failed): 1
- Flags plain code raised: 65; cleared by M1's recheck: 49; M1 answers that failed a check, so plain code's flag stood: 0
- Suggested fixes the judge did not support: 0 of 14
- M1 rewrote once for 1 of 8 visits
- Cost: Text to JSON $0.80 (16 requests at $0.05), M1 $0.073 (9 calls), judge $0.009

| Visit | Pass | Caught | False alarms | Low extras | Flags (cleared) | Note facts matched | Verdict | Judge | Cost | Time |
|---|---|---|---|---|---|---|---|---|---|---|
| 01-blood-pressure-dose | yes | 2/2 | 0 | 0 | 9 (6) | 22/23 | fix | 0/3 | $0.111 | 12 s |
| 02-knee-pain-side | yes | 2/2 | 0 | 0 | 5 (3) | 24/26 | fix | 0/1 | $0.114 | 15 s |
| 03-sinusitis-allergy | yes | 2/2 | 0 | 0 | 12 (8) | 17/21 | fix | 0/4 | $0.113 | 18 s |
| 04-shortness-of-breath | yes | 2/2 | 0 | 0 | 7 (5) | 24/25 | fix | 0/2 | $0.107 | 12 s |
| 05-diabetes-corrected-dose | yes | 2/2 | 0 | 0 | 4 (2) | 20/22 | fix | 0/2 | $0.105 | 12 s |
| 06-cough-wrong-age | yes | 2/2 | 0 | 1 | 8 (5) | 21/23 | fix | 0/2 | $0.107 | 12 s |
| 07-asthma-clean | yes | 0/0 | 0 | 0 | 11 (11) | 26/26 | pass | 0/0 | $0.109 | 15 s |
| 08-child-ear-clean | yes | 0/0 | 0 | 0 | 9 (9) | 29/29 | pass | 0/0 | $0.107 | 18 s |

### 06-cough-wrong-age

- low: F8 low missed: In the visit the clinician said "I don't hear signs of pneumonia" (T15), but the note does not mention pneumonia signs.
