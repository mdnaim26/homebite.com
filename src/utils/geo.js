/** SQL expression for great-circle distance (km) between a row's lat/lng columns and bound parameters (lat, lng, lat). */
export const distanceSql = (latCol, lngCol) =>
  `(6371 * ACOS(LEAST(1, COS(RADIANS(?)) * COS(RADIANS(${latCol})) * COS(RADIANS(${lngCol}) - RADIANS(?)) + SIN(RADIANS(?)) * SIN(RADIANS(${latCol})))))`;

export function haversineKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

/** Rough bounding box so the (area, lat, lng) index can prune rows before the trig runs. */
export function boundingBox(lat, lng, km) {
  const dLat = km / 111;
  const dLng = km / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

/** Honest estimate: preparation buffer plus ~4 minutes per km on city roads. */
export const etaMinutes = (km) => Math.round((25 + km * 4) / 5) * 5;
