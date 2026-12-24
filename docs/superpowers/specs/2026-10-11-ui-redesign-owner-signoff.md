# UI redesign — items needing owner sign-off (2026-10-11)

The redesign (sub-projects 1–5) is merged on local `main`, not pushed and not
deployed. These decisions were made provisionally so work could continue.
Each says what is shipped today and what to decide.

## Clinical (obstetric owner)

1. **Patient on a bed locked in HOSxP (ward board, B1).** Previously hidden
   behind a "ปิดบำรุง" tile yet counted as both occupied and locked. Now she
   stays visible with a "เตียงถูกล็อกใน HOSxP" chip and is counted once, as
   occupied. — Confirm.
2. **Patients without a usable bed number.** Admissions with a blank bed, a
   bed outside the ward layout, or two admissions on one bed used to vanish
   from the board. They now appear in "ยังไม่ได้จัดเตียง / ไม่ตรงผังเตียง" or
   on a shared-bed tile, and "มีผู้คลอด" counts patients (it can exceed
   occupied beds). — Confirm.
3. **Ward tile renamed "ระยะแฝงนาน"** (was "high-risk"). Its rule is
   admitted ≥ 12 h with cervix < 4 cm; it never counted CPD risk. When no
   cervix record exists the tile reads "ยังไม่มีบันทึกปากมดลูก ≥12 ชม.". —
   Confirm wording.
4. **Thresholds moved to config with values unchanged, but they disagree:**
   - Missed-ANC: hospital console 14 days vs province board 35 days
     (`HOSPITAL_CONSOLE` vs `ANC_OPS`).
   - ANC visit/day bands on the patient page 4 / 8 visits, 28 days vs
     `ANC_OPS` 5 / 35.
   - Labour phase at exactly 7 cm: ward tile = transition (≥ 7), patient
     page = "ระยะเร่ง" (≤ 7). Same Thai word, different ranges.
   - Fetal heart: the hospital page raises a red alarm for anything outside
     110–160; the patient page shows amber until below 100 or above 180.
   - Low blood pressure (< 90/60) is flagged on the patient page only.
   - Cervix below 4 cm is red on the ward board from the first hour, so a
     woman admitted at 2 cm an hour ago already reads as an alarm.
   — Choose one value for each.
5. **Kiosk CPD colours** now follow `RISK_LEVELS` (high ≥ 10, medium ≥ 5)
   instead of the kiosk's own ≥ 6 / ≥ 4, so CPD 6–9 is amber, not red, on the
   wall display. — Confirm.
6. **New Thai copy:** "ไม่ทราบประวัติแพ้ยา" when HOSxP sends no allergy data
   (was "ไม่มีประวัติแพ้ยา"); borderline BP "↑ เฝ้าระวัง"; weight-gain tile
   "น้ำหนักที่เพิ่ม". — Confirm.
   Added 2026-12-24 on the patient page, replacing English shorthand (the
   cut-offs did not change): สูงมาก / สูง / ต่ำ for blood pressure (was Severe /
   Gestational HT), ไข้, มาถึงใกล้คลอด (was Late presentation), ทารกตัวโต (was
   Macrosomia), ซีดรุนแรง / ซีด / ซีดเล็กน้อย, เล็กกว่าเกณฑ์ (fundal height
   below 28), ช้ากว่า 1 ซม./ชม., ท่าก้น / ท่าขวาง / ท่าเท้า (breech, transverse,
   footling), "CDSS - ยังไม่มีข้อมูลให้ประเมิน" on an empty partograph.
   ACTIVE labour reads "คลอดอยู่" on the patient page and "รอคลอด" on the
   hospital page — choose one.
   Vital signs older than 1 hour are now amber, and only while the woman is in
   labour (was amber from 15 minutes and red from 1 hour). — Confirm.

11. **Maternal watch (added 2026-12-24): PIH, PPH, shock index, MEOWS.** On
    screen it says "เกณฑ์ชั่วคราว รอสูติแพทย์รับรอง ใช้ประกอบการประเมิน
    ไม่แทนการตรวจ". It does not change the ANC risk level, CPD or LINE alerts.
    Rules and sources: `2026-12-24-maternal-watch-design.md`. The Thai (RTCOG)
    PIH and PPH guidelines could not be found online, so please check against
    them. — Approve or correct each:
    - Shock index: 0.9 amber, 1.4 red.
    - PIH: 140/90 amber; 160/110, or 140/90 with protein 2+ or more, red.
    - PIH risk: one of previous pre-eclampsia, diabetes, kidney disease or
      earlier high pressure; or two of first pregnancy, age 40 or more, BMI 35
      or more, twins. The hospital list does not separate gestational
      diabetes, so all diabetes counts. — Keep?
    - PPH: 500 ml amber, 1,000 ml red.
    - PPH risk: previous caesarean or uterine surgery, twins, more than 4
      births, pelvic mass, bleeding in pregnancy, Hct below 30%, birth before
      37 or after 41 weeks. One is medium risk, two or more high.
    - MEOWS: one red or two yellow values (bands in
      `src/config/maternal-watch.ts`).
    - A reading older than 24 hours is shown but not judged.
    - Urine protein written in a way the system cannot read is now "unknown",
      and "trace" is not abnormal.

12. **Pregnancy page (added 2026-12-24).** What it tells staff to do changed.
    The guideline weeks themselves did not. — Confirm each:
    - Next visit: the next of the eight contact weeks she can still attend.
      It used to be the first one missed, so 48% of current women were told
      week 12, long gone. Missed weeks are now listed separately.
    - Sugar test: replaced by item 16.
    - Tests without a result: amber, "ถึงกำหนดแล้ว แต่ยังไม่มีผลในระบบ", with a
      note to look in HOSxP before repeating the test. Was red "OVERDUE". No
      hospital has ever sent vaccines, anatomy scans or GBS results.
    - After the birth: no due-date, follow-up or test reminders. A late first
      visit is amber (was red). GA below 37 weeks carries no "preterm" label
      while the pregnancy goes on.
    - Impossible values (pressure 0/0, week -6585, weight 8105 kg) are treated
      as not recorded. They used to count as normal.
    - GA is worked out from the due date when HOSxP sends none, as on the board.
    - New words for visits: สงสัยครรภ์เป็นพิษ (140/90 with protein), ความดันสูง,
      ความดันค่อนข้างสูง, ลูกดิ้นน้อยลง, ห้ามให้ธาตุเหล็ก (Hb H, β-thalassemia
      major, β-thalassemia / Hb E). "ไม่พบความผิดปกติ" appears only when
      pressure, fetal heart, Hb, urine protein and movement were all recorded.

13. **Hospitals whose data stopped, and the bed drawer (added 2026-12-24).**
    — Confirm each:
    - "Nobody in labour" and a green map pin now need data less than 24 hours
      old. Otherwise: "ไม่ทราบจำนวน", a grey pin, and on the hospital page
      "ยังไม่ทราบว่ามีผู้คลอดหรือไม่". Kiosk pins turn grey too. A known risk
      stays red or amber however old it is.
    - A list of women older than 24 hours no longer says "ไม่มีสัญญาณเตือน". It
      says how old it is, in amber.
    - The field `lmp_from_us` was labelled "EDC จาก U/S". HOSxP uses it for a
      last period worked out from a scan, so it now reads
      "LMP ได้จากอัลตราซาวด์".
    - HOSxP column names are gone from every field. Thai labels replace them,
      e.g. ระยะแฝง / ระยะเร่ง, "สิ่งที่ขอให้ปลายทางทำ".
    - A save or delete that HOSxP refuses now says so. Vital signs, partograph,
      baby, complications and medicines used to fail without a word.
    - The refer-out form cannot be saved until the earlier record has been
      read, because saving blind would add a second one.
    - The read-only Labour ID field was removed from the pre-labour tab.
    - Search boxes (hospital, doctor, ICD-10, medicines) save only a row picked
      from the list, as before. Text typed and not picked now says so in amber,
      and names the earlier choice that would be saved instead.
    - An open vital-signs or partograph form stays, with what was typed, when
      the connection drops during a save.

14. **Newborn page: two figures corrected (added 2026-12-24).**
    - "ทารกจากครรภ์แฝด" counted every baby numbered 2 or higher (359). Most of
      those have no sibling on record. It now counts babies recorded with a
      sibling in the same birth (65 on 2026-12-24). — Confirm the definition.
    - HOSxP stores the sex as 1 or 2; the pages knew only M and F, so they said
      "not recorded" or printed the number. They now say ชาย or หญิง.

15. **Partograph (added 2026-12-24, asked for by the owner).** — Confirm:
    - Active labour starts at 4 cm. Hour 0 is the first reading of 4 cm or more,
      and the alert line starts there, no longer half an hour later.
    - Expected pace is 1.2-1.5 cm an hour, the same for first and later births
      (it was 1.0). The alert line rises 1.2 cm an hour; the band up to 1.5 is
      shaded. The action line stays 4 hours to the right.
    - The faster line makes more labours count as slow. Partograph warnings, the
      progress card, the ward board and the chatbot all use it.

16. **Diabetes in pregnancy (added 2026-12-24).** Limits: Department of Health
    antenatal manual 2565, pages 37-39. Display only: no risk level or LINE alert
    uses them. — Confirm each:
    - GCT 50 g: 140 needs an OGTT, 200 is diabetes.
    - OGTT: two of 95/180/155/140, or a fasting sugar of 126. Hospitals do not
      record whether 75 g or 100 g was given, so without a third hour a single
      value at 92/180/153 reads "ยังสรุปไม่ได้".
    - "น้ำตาลในเลือดสูงขณะตั้งครรภ์" also counts women the hospital marked
      "เบาหวาน". That item does not separate diabetes that began before the
      pregnancy. On 2026-12-24: 105 of 1,267 women, 78 of them from this mark. —
      Keep as one number?
    - One hospital also records "2hr.PG" and "PG Fasting". They are not counted,
      because the name does not say whether glucose was given. — Is this the
      75 g OGTT?
    - Everyone is due at 24-28 weeks. An earlier normal result has to be
      repeated. A woman with a risk factor is due from her first visit.
    - Risk factors read: age 35 or more, earlier baby over 4 kg, high blood
      pressure, sugar in the urine, and a hospital's own diabetes item. BMI,
      family history, blood fats, earlier gestational diabetes and PCOS are not
      sent, and the page says so.
    - These results can be seen across the province, like the rest of her page.
    - Risk items a hospital added itself (numbers above 18, e.g. gestational
      diabetes) raise her to HR1 whatever they say, as before. The page now
      shows the hospital's own wording. — Is HR1 right for these?

17. **Down syndrome screening (added 2026-12-24).** — Confirm each:
    - Due at 11-18 weeks. From week 11 a missing result is shown; after week 18
      it joins the overdue tests. She may have declined, and the page says so.
    - A high-risk screen is worded as "not a diagnosis", with CVS or
      amniocentesis to confirm.
    - The result is restricted like HIV: only hospitals that look after her see
      it. Others see "จำกัดสิทธิ์". The dashboard shows provincial totals with no
      list of names.
    - One hospital's results have arrived, as lab item "Trisomy 21". A text that
      names both low and high risk is shown as "ระบบอ่านผลไม่ได้", never as one
      of them. — Compare a few with HOSxP.
    - Other names (NIPT, Quad, ดาวน์) are the terms in use, not from data. —
      HOSxP data owner: which lab item names do the other hospitals use?

18. **Visits made elsewhere (added 2026-12-24, asked for by the owner).** Visits
    a hospital typed into HOSxP as made at another facility now count in the
    total, the first visit and the last visit. Two on one day are one visit.
    — Confirm they also satisfy the eight contact weeks.

## Privacy / PDPA (data protection owner)

7. **About page** previously claimed patient names are never shown. New text
   states names and CIDs are encrypted at rest and shown masked
   (e.g. "สมหญิง ข.", "3XXXXXXXX2121"), lists the ProviderID read-only login,
   and the access audit. — Approve wording.
8. **Login page** note previously said all patient data is encrypted. Now:
   "ชื่อและเลขบัตรประชาชนผู้ป่วยถูกเข้ารหัสและแสดงแบบปิดบังบางส่วน …". —
   Approve wording.
9. **Consult-doctor CIDs** are shown unmasked in the admin hospital dialog
   (admin-only). Not changed. — Decide whether to mask.

## Data (HOSxP data owner)

10. The ward occupancy SQL inner-joins `iptadm`; an admission with no
    `iptadm` row never reaches the board. Changing it is a query change in
    `src/config/hosxp-queries.ts`. — Decide.

## Accepted layout trade-offs (no action unless you object)

- Dashboard stacks to one column below ~1407 px viewport.
- Journey detail rail stacks below the main column under ~1160 px container,
  so risk/next action sit lower on tablets.
- Ward bed tiles have two tab stops (drag handle + open); a single drag-grip
  activator is a design follow-up.
