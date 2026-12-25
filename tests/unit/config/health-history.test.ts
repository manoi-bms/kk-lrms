// Which diagnoses of a past visit may leave the hospital, and which of them
// are long-standing conditions a consulting doctor should see first.
import { describe, expect, it } from 'vitest';
import {
  conditionsOf,
  isPrivateAllergyText,
  isPrivateText,
  isShareableDiagnosis,
} from '@/config/health-history';

describe('diagnoses that stay in the hospital', () => {
  it.each([
    ['HIV', 'B24'],
    ['HIV status', 'Z21'],
    ['syphilis', 'A53.9'],
    ['other sexually transmitted infection', 'A56.0'],
    ['chromosome disorder', 'Q90.9'],
    ['thalassemia', 'D56.1'],
    ['thalassemia carrier', 'D563'],
    ['depression', 'F32.9'],
    ['substance use', 'F15.2'],
    ['self-harm', 'X64'],
    ['history of self-harm', 'Z91.5'],
    ['maltreatment', 'T74.1'],
    ['assault', 'Y04'],
    ['induced abortion', 'O04.9'],
    ['examination after alleged rape', 'Z04.4'],
    ['HIV in pregnancy', 'O98.7'],
    ['mental disorder in pregnancy', 'O99.3'],
    ['syphilis, coded by the organ', 'N74.2'],
    ['syphilis of the heart', 'I98.0'],
    ['syphilis of the joints', 'M73.1'],
    ['chlamydia, coded by the organ', 'K67.0'],
    ['an infection that points to HIV', 'B59'],
    ['a tumour that points to HIV', 'C46.9'],
    ['immune deficiency', 'D84.9'],
    ['poisoning', 'T43.2'],
    ['suicidal thoughts', 'R45.8'],
    ['contact with HIV', 'Z20.6'],
    ['history of an infectious disease', 'Z86.1'],
    ['a code nobody listed', 'Y95'],
    ['screening for chromosomes', 'Z36.0'],
    ['a hereditary disease of the baby', 'O35.2'],
    ['hallucinations', 'R44.0'],
    ['after an abortion, whichever kind', 'O08.1'],
    ['syphilis of the aorta', 'I79.0'],
    ['syphilis of the bone', 'M90.1'],
    ['genital herpes, coded by the organ', 'N77.0'],
    ['alcoholic liver disease', 'K70.3'],
    ['alcoholic neuropathy', 'G62.1'],
    ['harm to the baby by drugs', 'O35.5'],
    ['a brain infection that points to HIV', 'A81.2'],
    ['a gut infection that points to HIV', 'A07.2'],
    ['Reiter disease', 'M02.3'],
    ['a false-positive syphilis test', 'R76.2'],
    ['social problems', 'Z35.7'],
    ['a wound of the vagina', 'S31.4'],
  ])('%s (%s)', (_, code) => {
    expect(isShareableDiagnosis(code)).toBe(false);
  });

  it('holds back anything that is not one clean ICD-10 code', () => {
    for (const code of ['', 'B24 J00', '9904', 'HIV', null, undefined]) {
      expect(isShareableDiagnosis(code)).toBe(false);
    }
  });

  it.each(['J00', 'O14.1', 'O149', 'I10', 'E11.9', 'N390', 'Z34.9', 'O03.9', 'J45.9', 'D55.0', 'B18.1', 'R10.1', 'M32.9', 'G40.9', 'Q21.1', 'Z92.1', 'N08.3', 'B37.3', 'O98.4', 'O02.1'])(
    'shares %s',
    (code) => {
      expect(isShareableDiagnosis(code)).toBe(true);
    },
  );
});

describe('words that give away what may not be shared', () => {
  it.each([
    'HIV infection',
    'antiHIV',
    'HIVexposed infant',
    'ติดเชื้อเอชไอวี',
    'Efavirenz',
    'NEVIRAPINE 200 mg',
    'GPO-VIR S30',
    'ผื่นจากยาต้านไวรัส',
    'แพ้ AZT',
    'Gonococcal infection',
    'โรคซิฟิลิส',
    'Thalassaemia trait',
    'ธาลัสซีเมีย',
    'EFV600',
    'TDF300/FTC200',
    'VDRL reactive',
    'TPHA positive',
    'Hb E trait',
    'HbH disease',
    'beta-thal trait',
    'ผู้ป่วยจิตเวช',
    'โรคซึมเศร้า',
    'ยาบ้า',
    'Methamphetamine use',
  ])('holds back "%s"', (text) => {
    expect(isPrivateText(text)).toBe(true);
  });

  it.each(['Penicillin', 'hives', 'Shivering', 'archived', 'Acyclovir', 'Pain in the right upper quadrant', 'ผื่นลมพิษ', 'Ibuprofen', 'Hypertension'])(
    'shares "%s"',
    (text) => {
      expect(isPrivateText(text)).toBe(false);
    },
  );
});

describe('allergy entries', () => {
  it.each([
    'Kaletra',
    'Indinavir',
    'Risperidone',
    'Fluoxetine',
    'Truvada',
    'Stocrin',
    'Aluvia',
    'Zilavir',
    'Neravir 200',
    'Combivir',
    'Viread',
    'ทีโนโฟเวียร์',
    'เอฟฟาไวเรนซ์',
    'เนวิราปีน',
    'ลามิวูดีน',
    'a new drug called Xyzavir',
    // Codes written into the card instead of words.
    'B24 แพ้ Co-trimoxazole',
    'Z21',
    'dx a53.9',
    'โรคภูมิคุ้มกันบกพร่อง',
    'immunocompromised',
    'genital herpes',
    'เริมที่อวัยวะเพศ',
    'หูดหงอนไก่',
    'Trisomy 21',
    'ดาวน์ซินโดรม',
    'โครโมโซมผิดปกติ',
    'depression',
    'จิตเภท',
    'พยายามฆ่าตัวตาย',
    'Prozac',
    'Seroquel',
    'chlorpromazine',
    'Haloperidol',
    'ธัลลัสซีเมีย',
    'ธาลาสซีเมีย',
    'Hb Bart',
    'therapeutic abortion',
    'termination of pregnancy',
    'domestic violence',
    'ล่วงละเมิดทางเพศ',
    'ถูกสามีทำร้ายร่างกาย',
    'alcoholism',
    'B 24',
    'B-24',
    'B.24',
    'PMTCT',
    'viral load <40',
    'syphilitic',
    'MDD',
    'panic disorder',
    'CPZ',
    'ฟลูออกซีทีน',
    'ริสเพอริโดน',
    'ฮาโลเพอริดอล',
    'Escitalopram',
    'ติดยา',
    'เมทาโดน',
    'Hb CS',
    'EA Bart',
    'a-thal1',
    'T21',
    'NIPT high risk',
    'Down syndrome',
    ...['F32.9', 'O98.7', 'O98-7', 'Z11.4', 'Z20.6', 'Z71.7', 'Z91.5', 'O99.3', 'Z64.0', 'C46.9', 'B59', 'T43.2', 'X64', 'Z 21'],
  ])('holds back "%s"', (text) => {
    expect(isPrivateAllergyText(text)).toBe(true);
  });

  it.each([
    'Acyclovir',
    'Oseltamivir (Tamiflu)',
    'Favipiravir',
    'อะไซโคลเวียร์',
    'ฟาวิพิราเวียร์',
    'Viral vaccine',
    'virus',
    'Penicillin',
    'Co-trimoxazole',
    'ปฏิเสธแพ้ยา',
    'Domperidone',
    'Droperidol',
    'Morphine respiratory depression',
    'Vitamin B12',
    'Alcohol แล้วผื่นแดง',
    'Misoprostol',
    'Insulin hypoglycemia',
    'ไฮโปไกลซีเมีย',
    'Amoxicillin 500 mg, MP rash',
    'เริ่มมีผื่นหลังกินยา',
    'L01',
    'Metoclopramide',
    'Plasil',
    'แพ้ Penicillin ความรุนแรงระดับ 3',
    'SJS, genital ulcer',
    'ผื่นที่ปากและอวัยวะเพศ',
    'BP down',
    'ไข้ T38.5',
    'Dose x10',
    'x 10 days',
    'every q 12 hr',
    'Z88.0 history of penicillin allergy',
    'L27.0',
    'T78.4',
    'CoQ10, B12',
    'a 50 mg tablet',
    'T 37.8',
    'Insulin U100',
    'Pen V250',
    'resp. depression',
    'เซพติซีเมีย',
    // Given for headaches and sleep far more often than for depression.
    'Amitriptyline',
    ...`Amoxicillin|Ampicillin|Cloxacillin|Dicloxacillin|Ceftriaxone|Cefazolin|Cephalexin|Cefixime
       |Gentamicin|Clindamycin|Erythromycin|Roxithromycin|Azithromycin|Metronidazole|Norfloxacin
       |Doxycycline|Bactrim|Isoniazid|Rifampicin|Paracetamol|Diclofenac|Mefenamic acid|Naproxen
       |Tramadol|Pethidine|Fentanyl|Lidocaine|Bupivacaine|Ketamine|Propofol|Oxytocin|Methergine
       |Terbutaline|Nifedipine|Hydralazine|Labetalol|Methyldopa|Magnesium sulfate|Enalapril
       |Ferrous fumarate|Folic acid|Metformin|Omeprazole|Ranitidine|Ondansetron|Dimenhydrinate
       |Chlorpheniramine|Hydroxyzine|Loratadine|Prednisolone|Dexamethasone|Salbutamol|Phenytoin
       |Carbamazepine|Phenobarbital|Promethazine|Prochlorperazine|Hyoscine|Aspirin|Warfarin|Heparin
       |Iodine|Povidone|Latex|กุ้ง|อาหารทะเล|ยาชา|เพนนิซิลิน|ซัลฟา`
      .split('|')
      .map((name) => name.trim()),
  ])('shares "%s"', (text) => {
    expect(isPrivateAllergyText(text)).toBe(false);
  });
});

describe('long-standing conditions', () => {
  it('does not call one kidney infection a kidney disease, nor a clot in the lung a heart disease', () => {
    const keys = (code: string) => conditionsOf([code]).map((c) => c.key);
    expect(keys('N10')).toEqual(['kidney_infection']);
    expect(keys('N18.3')).toEqual(['kidney']);
    expect(keys('I26.9')).toEqual(['clot']);
    expect(keys('O11')).toEqual(['chronic_ht', 'pregnancy_ht']);
  });

  it('knows a heart defect from birth, and the scar of a caesarean', () => {
    const keys = (code: string) => conditionsOf([code]).map((c) => c.key);
    expect(keys('Q21.3')).toEqual(['heart']);
    expect(keys('O82.0')).toEqual(['uterine_scar']);
  });

  it('names them in Thai, once each, however the code is written', () => {
    expect(conditionsOf(['I10', 'I10', 'E11.9', 'E119', 'J45.9']).map((c) => c.label)).toEqual([
      'ความดันโลหิตสูงเรื้อรัง',
      'เบาหวาน',
      'หอบหืด',
    ]);
  });

  it('keeps high blood pressure of pregnancy apart from chronic', () => {
    expect(conditionsOf(['O14.1']).map((c) => c.label)).toEqual(['ความดันสูงขณะตั้งครรภ์']);
    expect(conditionsOf(['O10.0']).map((c) => c.label)).toEqual(['ความดันโลหิตสูงเรื้อรัง']);
    expect(conditionsOf(['O24.4']).map((c) => c.label)).toEqual(['เบาหวานขณะตั้งครรภ์']);
  });

  it('says nothing about a cold', () => {
    expect(conditionsOf(['J00', 'Z34.9'])).toEqual([]);
  });

  it('never names a condition whose code may not be shared', () => {
    expect(conditionsOf(['D56.1', 'F32.9', 'B24'])).toEqual([]);
  });
});
