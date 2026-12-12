/**
 * Road distances for planning: great-circle distance between known places, times a
 * typical detour factor for Indian roads. Indicative only.
 */

/** Approximate coordinates of Indian origins and ports, for road distances. */
const COORD: Record<string, [number, number]> = {
  Rajkot: [22.3, 70.8],
  Ahmedabad: [23.02, 72.57],
  Pune: [18.52, 73.86],
  'New Delhi': [28.61, 77.21],
  Mumbai: [19.08, 72.88],
  'Nhava Sheva (JNPT)': [18.95, 72.95],
  Mundra: [22.84, 69.72],
  Pipavav: [20.92, 71.51],
  Chennai: [13.08, 80.29],
  Vadodara: [22.31, 73.18],
  Surat: [21.17, 72.83],
  Morbi: [22.82, 70.84],
  Nashik: [20.0, 73.79],
  Kolhapur: [16.7, 74.24],
  'Chhatrapati Sambhajinagar': [19.88, 75.34],
  Chakan: [18.76, 73.86],
  Lonavala: [18.75, 73.41],
  Panvel: [18.99, 73.12],
  Ludhiana: [30.9, 75.85],
  Jaipur: [26.91, 75.79],
  Moradabad: [28.84, 78.77],
  Kanpur: [26.45, 80.33],
  Tiruppur: [11.11, 77.34],
  Coimbatore: [11.02, 76.96],
  Bengaluru: [12.97, 77.59],
  Hyderabad: [17.39, 78.49],
  Kolkata: [22.57, 88.36],
  Visakhapatnam: [17.69, 83.22],
  Kochi: [9.97, 76.27],
};

/** Road distance in km: great-circle distance times a typical Indian road detour factor of 1.3. */
export function roadKmBetween(a: { name: string } | null | undefined, b: { name: string } | null | undefined): number | null {
  const p = a && COORD[a.name];
  const q = b && COORD[b.name];
  if (!p || !q) return null;
  const rad = Math.PI / 180;
  const dLat = (q[0] - p[0]) * rad;
  const dLon = (q[1] - p[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p[0] * rad) * Math.cos(q[0] * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round((2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3) / 10) * 10;
}


/** Surveyed road distances on the main export corridors, km. Preferred over the estimate. */
const ROAD_KM: Record<string, number> = { 'INRAJ-INNSA': 850, 'INAMD-INNSA': 540, 'INPNQ-INNSA': 130, 'INDEL-INNSA': 1420, 'INRAJ-INMUN': 290, 'INRAJ-INPAV': 230, 'INAMD-INMUN': 330 };

export function roadKm(from: string | null | undefined, to: string | null | undefined): number | null {
  if (!from || !to) return null;
  return ROAD_KM[`${from}-${to}`] ?? ROAD_KM[`${to}-${from}`] ?? null;
}

/** The best road distance we have: surveyed corridor first, then the estimate. */
export function roadDistance(a: { name: string; locode?: string | null } | null | undefined, b: { name: string; locode?: string | null } | null | undefined): number | null {
  return roadKm(a?.locode, b?.locode) ?? roadKmBetween(a, b);
}
