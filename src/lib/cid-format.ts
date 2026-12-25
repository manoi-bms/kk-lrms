// The shape of a Thai citizen ID. Apart from cid.ts because that needs Node's
// crypto, which must not end up in the browser.
const DIGITS_13 = /^\d{13}$/;

export function isValidCid13(value: unknown): value is string {
  return typeof value === 'string' && DIGITS_13.test(value);
}
