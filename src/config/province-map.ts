// The province map: which provinces have sub-district shapes, and its words.
export type MapLayer = 'labor' | 'homes';

/** Sub-district shapes by province code. Without them there is no 3D map and no
 *  map of where women live; the hospital street map works everywhere. */
export const AREA_SHAPES_SRC: Readonly<Record<string, string>> = {
  '40': '/geo/khon-kaen-tambons.json',
};
/** The licence (CC BY 4.0) asks for this to be visible beside the map. */
export const AREA_SHAPES_CREDIT = 'ขอบเขตตำบล: OpenGISData-Thailand (CC BY 4.0)';

export const MAP_LAYER_TH: Record<MapLayer, string> = {
  labor: 'ห้องคลอด',
  homes: 'ที่อยู่หญิงตั้งครรภ์',
};

/** HOSxP keeps the address on the patient card; nobody confirms she is there. */
export const HOME_ADDRESS_NOTE_TH = 'ตามที่อยู่ในทะเบียนผู้ป่วยของ HOSxP อาจไม่ใช่ที่พักปัจจุบัน';
export const REFERRAL_ARC_TH = 'เส้นโค้งคือการส่งต่อใน 7 วันที่ผ่านมา';
