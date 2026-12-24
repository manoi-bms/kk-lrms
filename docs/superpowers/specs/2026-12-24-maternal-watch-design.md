# Maternal watch: PIH, PPH, shock index and MEOWS

Requested by the owner on 2026-12-24: the main dashboard does not show the risk
of PIH and PPH, there is no shock index for each woman or overall, and other
important scores are missing.

**Status: provisional.** Display only. Nothing here changes the ANC risk level,
the CPD score, or LINE alerts. The thresholds need obstetric sign-off (item 11
of `2026-10-11-ui-redesign-owner-signoff.md`).

## What was missing, checked against live data

| Gap | Finding |
| --- | --- |
| Repeated vital signs | `cached_vital_signs` had 0 rows. Browser sync never read `ipd_nurse_note`, where nurses record them. One hospital has about 10 readings per admission. |
| After the birth | Blood loss, blood pressure and pulse after the placenta are in `labor.placenta_bloodloss / placenta_bps / placenta_bpd / placenta_heart`. Never read. |
| Impossible values | One admission blood pressure is stored as 13382. Readings need a plausibility gate before any score. |
| Urine protein | Hospitals write `+1` and `ปกติ`; the parser only knew `1+` and `negative`. |
| Complication codes | Not used. `labour_complication_id` 9 means retained placenta at one hospital and haemorrhage at another, and one site has the same code on 701 records. |

| Clock times | Hospitals send Thai clock time without a zone; it was stored as UTC, 7 hours late. A "last 24 hours" rule cannot work on that. New rows are right from `0bec879`; stored rows are not corrected. |
| Hospital page | "Latest readings" and the pressure and fetal heart alarms read two fields no route ever sent, so they were always empty. |

## Where the readings come from

- `src/lib/labor-vitals-pull.ts` reads `ipd_nurse_note` and the `labor.placenta_*`
  fields for the admission numbers (AN) already on the board, two queries per
  sync. A failed or partial answer never removes stored readings.
- `src/services/vital-readings.ts` joins nurse notes, delivery, partograph and
  admission into one series per woman. Every screen reads from it.
- `src/services/watch-overview.ts` evaluates the rules and counts them. The
  ward board computes the shock index, PIH and MEOWS from its own live bed
  feed (pulse and pressure come from one nurse-note row) and joins the risk
  factors by AN.
- **Blood loss of 0 is "not measured"**: the note form stores 0 when nobody
  typed anything (62,296 notes at one hospital).
- **Pregnancies are judged at the last visit** with a pressure, whatever its
  age; the registry already leaves out women not seen for 60 days.

## Where it is shown

| Screen | What |
| --- | --- |
| Dashboard | Counts per condition for labour and pregnancy; reasons on each labour row; headline goes red only for a dangerous reading or high CPD |
| Pregnancy board | Four counts, each opening exactly the women it counts; reason on the row |
| Pregnancy page | A card with PIH and PPH while she is pregnant; a dangerous pressure leads the page |
| Patient page | A card with all four, the values behind them and what is missing; charts |
| Hospital page | Reasons on the row, shock index and the age of every reading |
| Ward board | Shock index under the pulse; chips for the rest |

## Rules

Every rule is in `src/config/maternal-watch.ts` with its source.

- **Shock index** = pulse / systolic pressure of the same reading, rounded to two
  decimals before it is compared, so the number and its label never disagree.
  0.9 watch, 1.4 urgent, 1.7 critical (El Ayadi 2016, PLoS ONE; the normal range
  just after birth is 0.52 to 0.89, Nathan 2016). The study population was women
  with obstetric haemorrhage; before birth the index is only a prompt to measure
  again.
- **PIH**: 160/110 or higher, or 140/90 or higher with protein 2+ or more, is
  red. 140/90 or higher is amber. Otherwise "at risk" with one high or two
  moderate factors (NICE NG133). Protein 2+ as severe comes from the local
  screening PDF already used by the maternal screen.
- **PPH**: blood loss 1,000 ml or more is red, 500 ml or more is amber (the
  limits the patient page already used). Otherwise the CMQCC V3.0 admission
  factors: one medium factor is medium risk; two medium factors are high risk.
- **MEOWS** (Singh 2012, as reprinted in PMC5910060): one red or two yellow
  values trigger. It fires on 8.5% of 527 real admissions. NEWS2, which HOSxP
  stores, is not used because it is not made for pregnancy.

## Never a false all-clear

- No reading, a reading older than 24 hours, or an incomplete set is "ข้อมูลไม่พอ",
  counted on its own, never as normal and never green.
- "No factor found" is worded as "not found in what was recorded".
- Overview counts come from the server and always say how many women had data.
- Only current pregnancies count (the registry rule in `anc-freshness.ts`).

## Not included, and why

- Family history, birth interval, polyhydramnios, platelets, previous PPH and
  placenta praevia: no hospital sends them, so they are listed as not checked.
- Bishop score: cervix consistency and position are not recorded.
- "Diabetes" in the hospital list does not separate gestational diabetes; it is
  counted as a high factor for PIH until the owner decides.
