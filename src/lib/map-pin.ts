// Province-map pins outside the kiosk: the number of women in labour at each
// hospital. Hospitals with nobody in labour shrink to a dot so the busy ones
// stand out. Styles: `.kk-count-pin` in globals.css.

const COUNT_PX = 28;
const DOT_PX = 13;

export interface CountPinInput {
  /** Risk colour from the map palette. */
  color: string;
  /** Women in labour (server aggregate). */
  count: number;
  isHigh: boolean;
  isSelected: boolean;
  isOffline: boolean;
}

export function countPin({ color, count, isHigh, isSelected, isOffline }: CountPinInput): {
  html: string;
  sizePx: number;
} {
  const sizePx = count > 0 ? COUNT_PX : DOT_PX;
  const classes = [
    'kk-count-pin',
    count > 0 ? '' : 'kk-count-pin--dot',
    isHigh ? 'kk-count-pin--high' : '',
    isSelected ? 'kk-count-pin--selected' : '',
    isOffline ? 'kk-count-pin--offline' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    html: `<div class="${classes}" style="--pin-color:${color};--pin-size:${sizePx}px">${count > 0 ? count : ''}</div>`,
    sizePx,
  };
}
