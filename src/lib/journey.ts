import { getRoute, pointAt } from '@/lib/route';
import { timeAtFraction, type LegSchedule, type Schedule } from '@/lib/schedule';

/**
 * A point on a shipment's journey, read off the schedule: which leg, how far along, and
 * when the box passes it. Used by the route probe on the globe and by the route ride.
 */
export interface JourneyPoint {
  legIndex: number;
  leg: LegSchedule;
  label: string;
  /** Ground fraction along the leg, 0..1. */
  f: number;
  lat: number;
  lon: number;
  /** Distance along this leg, and its length, km. */
  kmOnLeg: number;
  legKm: number;
  /** Distance from the shipment's origin, and the whole journey, km. */
  kmFromOrigin: number;
  totalKm: number;
  /** Scheduled hour the box passes this point. */
  h: number;
  /** CO₂e emitted from the origin up to this point, kg. */
  co2Kg: number;
}

export function journeyPoint(schedule: Schedule, legIndex: number, f: number): JourneyPoint {
  const i = Math.max(0, Math.min(schedule.legs.length - 1, legIndex));
  const leg = schedule.legs[i];
  const t = Math.max(0, Math.min(1, f));
  const route = getRoute(leg.routeId);
  const p = pointAt(route, t);
  let before = 0;
  let co2 = 0;
  for (let k = 0; k < i; k++) {
    before += schedule.legs[k].km;
    co2 += schedule.legs[k].co2Kg;
  }
  const totalKm = schedule.legs.reduce((a, l) => a + l.km, 0);
  return {
    legIndex: i,
    leg,
    label: route.label,
    f: t,
    lat: p.lat,
    lon: p.lon,
    kmOnLeg: leg.km * t,
    legKm: leg.km,
    kmFromOrigin: before + leg.km * t,
    totalKm,
    h: timeAtFraction(leg.segs, t),
    co2Kg: co2 + leg.co2Kg * t,
  };
}

/**
 * The route ride's pacing. Each leg gets screen time in proportion to its length, but
 * never less than `minShare` of the ride: a 40 km truck leg next to an 11,000 km voyage
 * would otherwise flash past in a fraction of a second.
 */
export interface RidePlan {
  /** Cumulative ride fraction at the start of each leg, plus 1 at the end. */
  starts: number[];
}

export function ridePlan(schedule: Schedule, minShare = 0.12): RidePlan {
  const n = schedule.legs.length;
  if (n === 0) return { starts: [0, 1] };
  const total = schedule.legs.reduce((a, l) => a + l.km, 0) || 1;
  const floor = Math.min(minShare, 1 / n);
  const raw = schedule.legs.map((l) => Math.max(floor, l.km / total));
  const sum = raw.reduce((a, b) => a + b, 0);
  const starts = [0];
  for (const w of raw) starts.push(starts[starts.length - 1] + w / sum);
  starts[n] = 1;
  return { starts };
}

/** Where the ride is at fraction `u` of its length: the leg and the fraction along it. */
export function rideAt(plan: RidePlan, u: number): { legIndex: number; f: number } {
  const t = Math.max(0, Math.min(1, u));
  const s = plan.starts;
  let i = 0;
  while (i < s.length - 2 && t >= s[i + 1]) i++;
  const span = s[i + 1] - s[i];
  return { legIndex: i, f: span > 0 ? (t - s[i]) / span : 0 };
}

/** The inverse of rideAt: the ride fraction at a point on a leg. */
export function rideParam(plan: RidePlan, legIndex: number, f: number): number {
  const s = plan.starts;
  const i = Math.max(0, Math.min(s.length - 2, legIndex));
  return s[i] + (s[i + 1] - s[i]) * Math.max(0, Math.min(1, f));
}
