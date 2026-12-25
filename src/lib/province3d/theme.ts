// Colours of the 3D province. The page theme comes from the design tokens; the
// wall display keeps the kiosk's dark map palette.
import { COLOR } from '@/config/design-tokens';
import { mapPalette, type MapMode } from '@/config/map-palette';

export interface SceneTheme {
  /** Tints of the land, dealt out by district so neighbours differ. */
  land: readonly string[];
  /** From no women to the most women living in a sub-district. */
  ramp: readonly [none: string, most: string];
  plinth: string;
  edge: string;
  edgeOpacity: number;
  border: string;
  arc: string;
  arcOpacity: number;
  traveller: string;
  landmark: string;
  /** Line around the chosen sub-district. */
  selected: string;
  sky: string;
  ground: string;
  skyStrength: number;
  sunStrength: number;
  shadow: number;
}

const LIGHT: SceneTheme = {
  land: ['#FFFFFF', '#F1F6FC', '#E3ECF7'],
  ramp: ['#F3F7FC', '#234A86'],
  plinth: COLOR.brand,
  edge: '#9DB4CF',
  edgeOpacity: 0.55,
  border: '#6D8BB3',
  arc: COLOR.brand,
  arcOpacity: 0.42,
  traveller: COLOR.brandStrong,
  landmark: COLOR.inkSubtle,
  selected: COLOR.ink,
  sky: '#FFFFFF',
  ground: '#C6D5E8',
  skyStrength: 2.2,
  sunStrength: 1.7,
  shadow: 0.16,
};

const kiosk = mapPalette('kiosk');
const KIOSK: SceneTheme = {
  land: ['#12304F', '#153758', '#193F63'],
  ramp: ['#12304F', '#7DB7F0'],
  plinth: '#0A1D33',
  edge: kiosk.boundaryStroke,
  edgeOpacity: 0.22,
  border: '#3E6F9F',
  arc: kiosk.boundaryStroke,
  arcOpacity: 0.55,
  traveller: '#D6EAFF',
  landmark: kiosk.idle,
  selected: '#FFFFFF',
  sky: '#CFE3FA',
  ground: '#0B1B2E',
  skyStrength: 2,
  sunStrength: 1.6,
  shadow: 0.4,
};

export const sceneTheme = (mode: MapMode): SceneTheme => (mode === 'kiosk' ? KIOSK : LIGHT);
