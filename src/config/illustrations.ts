// Static, pre-generated illustrations (scripts/illustrations/manifest.json).
// Qwen-Image-2.1 output; license signed off 2026-10-11 (see illustrationsEnabled).
export type IllustrationName = 'ward' | 'referral' | 'stale' | 'generic' | 'calm';

/** Small cut-outs for empty and error states. */
export const ILLUSTRATION_SRC: Record<IllustrationName, string> = {
  ward: '/illustrations/empty-ward.webp',
  referral: '/illustrations/empty-referral.webp',
  stale: '/illustrations/state-stale.webp',
  generic: '/illustrations/generic.webp',
  calm: '/illustrations/all-calm.webp',
};

export type SceneName =
  'province' | 'anc' | 'ward' | 'referral' | 'newborn' | 'hospital' | 'desk' | 'team' | 'call';

/** Wide page-top scenes. The subject sits in the right half and the left half
 *  is plain, so a heading can go there. `province` is an imagined landscape and
 *  must never be presented as a map of Khon Kaen. */
export const SCENE_SRC: Record<SceneName, string> = {
  province: '/illustrations/scene-province.webp',
  anc: '/illustrations/scene-anc.webp',
  ward: '/illustrations/scene-ward.webp',
  referral: '/illustrations/scene-referral.webp',
  newborn: '/illustrations/scene-newborn.webp',
  hospital: '/illustrations/scene-hospital.webp',
  desk: '/illustrations/scene-desk.webp',
  team: '/illustrations/scene-team.webp',
  call: '/illustrations/scene-call.webp',
};

/** Shown where HOSxP has no photo of the patient. */
export const PATIENT_PLACEHOLDER_SRC = '/illustrations/patient-placeholder.webp';

/** Full-height login picture, always rendered with alt="". */
export const HERO_ILLUSTRATION_SRC = {
  loginHero: '/illustrations/login-hero.webp',
} as const;

/** Default ON — the Qwen Research License was signed off by the owner on
 *  2026-10-11. `NEXT_PUBLIC_ILLUSTRATIONS_ENABLED=false` is the kill switch
 *  (EmptyState then falls back to icons). */
export function illustrationsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ILLUSTRATIONS_ENABLED !== 'false';
}
