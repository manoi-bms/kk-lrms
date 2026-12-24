# UI redesign v2

Requested by the owner on 2026-12-24: the October look still felt poor; redesign every screen and use more supporting pictures from the BMS image service. The owner accepted the direction from mockups the same day.

## What was wrong

- Cards inside cards, five to seven stacked sections, and the same CPD figures in four or five places.
- Zero tiles given the same weight as numbers that need action.
- Sync status in four places; explanations longer than the data they explain.
- On a phone the dashboard ran to 6,450 px, one tile per number.
- Missing data repeated line by line ("ยังไม่มีบันทึก"), broken-image text where a photo was missing.

## Principles

1. **Say it first.** Each page opens with one sentence: how many, and who needs attention. The calm case ("ไม่มีผู้คลอดเสี่ยงสูง") is the common one and must look finished, not empty.
2. **One place per fact.** A number appears once on a page. Sync status lives in the header bar; the page's own time sits under its sentence.
3. **Rows, not cards in cards.** One white panel per topic, split by hairlines.
4. **Pictures set the scene, never carry data.** One cut-paper scene per page, `alt=""`, off with the existing kill switch.
5. **Missing data is one quiet line**, naming what is missing.

## Look

- Colour: page `#F2F6FA`, ink `#14283D`, navy `#1B3A6B`, soft blue `#E4EDF8`. Risk and status colours are unchanged.
- Type: Google Sarabun for everything, titles and large numbers included (owner, 2026-12-25; replaces Anuphan). JetBrains Mono only for real code: API keys, samples, server addresses. The 13 px floor stays.
- Corners: 9 px controls, 16 px panels. Pills only for status.
- Menu: 92 px rail with an icon and a label on wide screens; bottom tabs on phones and tablets.

## What real data allows (checked 2026-12-24, counts only)

18 women in labour: CPD score 18 (all low), time in ward 18 (8 over three days), weeks 15, dilation at admission 8, partograph 0. `cached_vital_signs` is empty, so "last vital signs" is always blank on the dashboard. 97% of 2,531 pregnancies have a due date.

- Dashboard rows lead with time in ward. Dilation shows only when recorded.
- Pregnancy rows carry the 0–40 week bar.
- The ward board reads HOSxP live, so its dilation bar stays, with a plain "not recorded" state.

## Not changing

Clinical thresholds, risk colours, Thai clinical wording, PDPA masking, permissions, and the kiosk's dark layout. Totals still come from server aggregates, never from the length of a fetched list. Open owner sign-offs in `2026-10-11-ui-redesign-owner-signoff.md` stay open.

## Order

1. Foundation: colours, type, corners, menu, header, scene header, pictures.
2. Dashboard, ward board, pregnancy list, login.
3. Journey detail, patient, hospital console, hospitals, referrals, outcomes.
4. Admin, profile, about, calls, provider completion, empty and error states.

Each step ends with screenshots at 1440, 820 and 390 px using made-up data. Nothing is merged or deployed before the owner has seen the real pages.
