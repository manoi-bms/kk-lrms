// How the baby lies, from the free-text name HOSxP stores (anc_baby_position).
// Whole values only: matching single letters once turned BREECH and TRANSVERSE
// into CEPHALIC. Anything not listed is shown exactly as recorded.
const NOT_HEAD_DOWN_TH = new Map([
  ['BREECH', 'ท่าก้น'],
  ['FOOT', 'ท่าเท้า'],
  ['FOOTLING', 'ท่าเท้า'],
  ['TRANSVERSE', 'ท่าขวาง'],
  ['OBLIQUE', 'ท่าเฉียง'],
  ['ท่าก้น', 'ท่าก้น'],
  ['ท่าขวาง', 'ท่าขวาง'],
]);

export interface FetalPosition {
  /** null = nothing recorded. */
  text: string | null;
  /** True only for a position known not to be head-down. */
  notHeadDown: boolean;
}

export function fetalPosition(recorded: string | null | undefined): FetalPosition {
  const value = recorded?.trim();
  if (!value) return { text: null, notHeadDown: false };
  const named = NOT_HEAD_DOWN_TH.get(value.toUpperCase());
  return named ? { text: named, notHeadDown: true } : { text: value, notHeadDown: false };
}
