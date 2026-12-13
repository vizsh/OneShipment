/** Reads the live stores into a Snapshot, at the moment a question is asked. */
import { FLEET, MODE_LABEL } from '@/data/fleet';
import { SHIPMENT_IDS, FLAGSHIP } from '@/data/shipment';
import { ANCHOR_MS } from '@/lib/format';
import { verifyChain } from '@/lib/record';
import { batonAt, isDoneAt } from '@/lib/schedule';
import { useCollab } from '@/store/collab';
import { useRecord } from '@/store/record';
import { getSchedule, getScheduleFor, inputsOf, planOf, useShipment } from '@/store/shipment';
import type { PortfolioRow, Snapshot } from './knowledge';

export function takeSnapshot(): Snapshot {
  const s = useShipment.getState();
  const c = useCollab.getState();
  const nowH = s.nowH;
  const schedule = getSchedule();
  const portfolio: PortfolioRow[] = SHIPMENT_IDS.map((id) => {
    const f = FLEET[id];
    const sc = getScheduleFor(id);
    return {
      id,
      route: `${f.origin} → ${f.destination}`,
      cargo: f.cargo,
      modes: f.modes.map((m) => MODE_LABEL[m]).join(' · '),
      deliveredH: sc.deliveredH,
      done: sc.milestones.filter((m) => isDoneAt(m, nowH, nowH)).length,
      total: sc.milestones.length,
      holder: batonAt(sc, nowH, nowH).role,
      rolled: sc.rolled,
      flagship: id === FLAGSHIP,
    };
  });
  return {
    nowH,
    nowMs: ANCHOR_MS + nowH * 3_600_000,
    schedule,
    plan: planOf(inputsOf(s)),
    docsVerified: s.docsVerified,
    redSea: s.redSea,
    customs: s.customs,
    highway: s.highway,
    requests: c.requests,
    tasks: c.tasks,
    notices: c.notices,
    events: useRecord.getState().events,
    chain: chainOf(useRecord.getState().events),
    portfolio,
  };
}

let chainMemo: { events: unknown; result: Snapshot['chain'] } | null = null;
/** Verifying is a hash per event; the record only grows, so remember the last answer. */
function chainOf(events: ReturnType<typeof useRecord.getState>['events']): Snapshot['chain'] {
  if (chainMemo?.events === events) return chainMemo.result;
  const v = verifyChain(events);
  const result = v.ok ? { ok: true, count: v.count } : { ok: false, count: events.length, brokenAt: v.brokenAt };
  chainMemo = { events, result };
  return result;
}
