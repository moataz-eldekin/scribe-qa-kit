# Eval results

Run 2026-12-14 17:57. 8 of 8 visits pass.

- Planted errors caught (a flag that stands after the recheck): 12 of 12
- False alarms (high or medium flags that match no planted error): 0
- Flags on facts the note got right (must-not list): 0
- Low flags that match no planted error (counted, not failed): 1
- Flags plain code raised: 63; cleared by M1's recheck: 49; M1 answers that failed a check, so plain code's flag stood: 0
- Suggested fixes the judge did not support: 0 of 12
- M1 rewrote once for 4 of 8 visits
- Cost: Text to JSON $0.80 (16 requests at $0.05), M1 $0.096 (12 calls), judge $0.008

| Visit | Pass | Caught | False alarms | Low extras | Flags (cleared) | Note facts matched | Verdict | Judge | Cost | Time |
|---|---|---|---|---|---|---|---|---|---|---|
| 01-blood-pressure-dose | yes | 2/2 | 0 | 0 | 8 (5) | 24/25 | fix | 0/3 | $0.118 | 15 s |
| 02-knee-pain-side | yes | 2/2 | 0 | 1 | 5 (2) | 24/26 | fix | 0/2 | $0.113 | 12 s |
| 03-sinusitis-allergy | yes | 2/2 | 0 | 0 | 8 (6) | 18/22 | fix | 0/2 | $0.109 | 15 s |
| 04-shortness-of-breath | yes | 2/2 | 0 | 0 | 9 (7) | 25/26 | fix | 0/2 | $0.108 | 15 s |
| 05-diabetes-corrected-dose | yes | 2/2 | 0 | 0 | 6 (4) | 17/19 | fix | 0/2 | $0.107 | 9 s |
| 06-cough-wrong-age | yes | 2/2 | 0 | 0 | 8 (6) | 20/22 | fix | 0/1 | $0.107 | 15 s |
| 07-asthma-clean | yes | 0/0 | 0 | 0 | 9 (9) | 25/25 | pass | 0/0 | $0.118 | 21 s |
| 08-child-ear-clean | yes | 0/0 | 0 | 0 | 10 (10) | 27/27 | pass | 0/0 | $0.117 | 21 s |

### 02-knee-pain-side

- low: F5 low missed: In the visit the clinician said "Nothing on the exam suggests a tear." (T15), but the note does not mention meniscus tear.
