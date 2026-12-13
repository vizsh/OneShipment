import { describe, expect, it } from 'vitest';

import { buildSchedule, DEFAULT_INPUTS } from '@/lib/schedule';
import { journeyPoint, rideAt, ridePlan, rideParam } from '@/lib/journey';

const schedule = buildSchedule({ ...DEFAULT_INPUTS, nowH: 0, actuals: {} });

describe('journeyPoint', () => {
  it('reads distance, time and carbon off the schedule', () => {
    const last = schedule.legs.length - 1;
    const start = journeyPoint(schedule, 0, 0);
    const end = journeyPoint(schedule, last, 1);
    expect(start.kmFromOrigin).toBe(0);
    expect(end.kmFromOrigin).toBeCloseTo(end.totalKm, 6);
    expect(end.co2Kg).toBeCloseTo(
      schedule.legs.reduce((a, l) => a + l.co2Kg, 0),
      6,
    );
    expect(end.h).toBeGreaterThan(start.h);
  });

  it('passes points later the further along a leg they are', () => {
    const sea = schedule.legs.findIndex((l) => l.mode === 'sea');
    expect(journeyPoint(schedule, sea, 0.8).h).toBeGreaterThan(journeyPoint(schedule, sea, 0.2).h);
  });
});

describe('ride plan', () => {
  const plan = ridePlan(schedule);

  it('covers the ride from 0 to 1 and gives every leg screen time', () => {
    expect(plan.starts[0]).toBe(0);
    expect(plan.starts[plan.starts.length - 1]).toBe(1);
    for (let i = 0; i < schedule.legs.length; i++) expect(plan.starts[i + 1] - plan.starts[i]).toBeGreaterThan(0.05);
  });

  it('round-trips between ride fraction and leg position', () => {
    for (const u of [0, 0.1, 0.37, 0.5, 0.82, 1]) {
      const at = rideAt(plan, u);
      expect(rideParam(plan, at.legIndex, at.f)).toBeCloseTo(u, 9);
    }
  });
});
