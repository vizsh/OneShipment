/**
 * The first-export desk's readiness check (doc §9.2): the registrations an Indian MSME
 * needs before its first shipment, each validated, with what it unlocks, who issues it
 * and how to get it. A missing or expired item becomes the next task, not a surprise at
 * the port.
 */
import { checkAdCode, checkGstin, checkIec, checkUdyam, iecMatchesGstin, type Check } from './validate';

export interface ExporterProfile {
  firm: string;
  iec: string;
  gstin: string;
  adCode: string;
  /** Registration-cum-Membership Certificate from an export promotion council. */
  rcmc: { council: string; number: string; validTo: string };
  /** GST Letter of Undertaking ARN and the financial year it covers ("2026-27"). */
  lut: { arn: string; fy: string };
  udyam: string;
}

export type ItemId = 'iec' | 'gstin' | 'adCode' | 'rcmc' | 'lut' | 'udyam';

export interface ReadinessItem {
  id: ItemId;
  label: string;
  state: 'ok' | 'todo' | 'invalid';
  detail: string;
  unlocks: string;
  authority: string;
  howTo: string;
  /** Blocks the first shipment, or only costs money if missing. */
  blocking: boolean;
}

/** The Indian financial year a date falls in, e.g. 2026-12-13 → "2026-27". */
export function fyOf(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

const state = (c: Check, empty: boolean): ReadinessItem['state'] => (empty ? 'todo' : c.ok ? 'ok' : 'invalid');

export function readiness(p: ExporterProfile, today: string): ReadinessItem[] {
  const iec = checkIec(p.iec);
  const gst = checkGstin(p.gstin);
  const ad = checkAdCode(p.adCode);
  const ud = checkUdyam(p.udyam);
  const fy = fyOf(today);
  const rcmcLive = p.rcmc.number.trim() && p.rcmc.validTo >= today;
  const lutLive = p.lut.arn.trim() && p.lut.fy === fy;
  return [
    {
      id: 'iec',
      label: 'Importer-Exporter Code (IEC)',
      state: state(iec, !p.iec.trim()),
      detail: iec.ok ? `${p.iec.toUpperCase()}${p.gstin && !iecMatchesGstin(p.iec, p.gstin) ? ' · does not match the PAN inside the GSTIN' : ' · matches the PAN in the GSTIN'}` : iec.why,
      unlocks: 'Any export at all: customs will not accept a shipping bill without it.',
      authority: 'DGFT',
      howTo: 'Apply online on the DGFT portal with PAN, bank certificate and address proof; update it every year between April and June.',
      blocking: true,
    },
    {
      id: 'gstin',
      label: 'GST registration (GSTIN)',
      state: state(gst, !p.gstin.trim()),
      detail: gst.ok ? `${p.gstin.toUpperCase()} · check character verified` : gst.why,
      unlocks: 'The tax invoice, the e-way bill and the IGST refund or LUT route.',
      authority: 'GSTN',
      howTo: 'Register on the GST portal; the GSTIN arrives after verification.',
      blocking: true,
    },
    {
      id: 'adCode',
      label: 'AD code registered at the port',
      state: state(ad, !p.adCode.trim()),
      detail: ad.ok ? `${p.adCode} · registered on ICEGATE` : ad.why,
      unlocks: 'Export proceeds and incentives (RoDTEP, drawback) reach your bank account.',
      authority: 'Your AD bank, then ICEGATE',
      howTo: 'Ask your bank for the AD code letter, then register it on ICEGATE for each port you ship from.',
      blocking: true,
    },
    {
      id: 'lut',
      label: `GST Letter of Undertaking for ${fy}`,
      state: !p.lut.arn.trim() ? 'todo' : lutLive ? 'ok' : 'invalid',
      detail: !p.lut.arn.trim() ? 'Not filed for this year.' : lutLive ? `ARN ${p.lut.arn} · valid for ${fy}` : `ARN ${p.lut.arn} covers ${p.lut.fy}; file a new one for ${fy}.`,
      unlocks: 'Export without paying IGST up front, so cash is not locked up waiting for a refund.',
      authority: 'GSTN (form GST RFD-11)',
      howTo: 'File RFD-11 on the GST portal at the start of each financial year; it is accepted on filing.',
      blocking: false,
    },
    {
      id: 'rcmc',
      label: 'RCMC from an export promotion council',
      state: !p.rcmc.number.trim() ? 'todo' : rcmcLive ? 'ok' : 'invalid',
      detail: !p.rcmc.number.trim() ? 'No RCMC on file.' : rcmcLive ? `${p.rcmc.council} · ${p.rcmc.number} · valid to ${p.rcmc.validTo}` : `${p.rcmc.council} RCMC expired on ${p.rcmc.validTo}. Renew before claiming benefits.`,
      unlocks: 'Foreign Trade Policy benefits and some council schemes; buyers sometimes ask for it.',
      authority: 'Your sector’s export promotion council',
      howTo: 'Renew on the DGFT portal under the council for your product; it is valid for five years.',
      blocking: false,
    },
    {
      id: 'udyam',
      label: 'Udyam registration (MSME)',
      state: state(ud, !p.udyam.trim()),
      detail: ud.ok ? `${p.udyam.toUpperCase()}` : ud.why,
      unlocks: 'MSME schemes, sponsored first-export seats (such as RAMP cohorts) and priority credit.',
      authority: 'Ministry of MSME (Udyam portal)',
      howTo: 'Register free on the Udyam portal with Aadhaar and PAN.',
      blocking: false,
    },
  ];
}

export function readinessScore(items: ReadinessItem[]) {
  const ok = items.filter((i) => i.state === 'ok').length;
  const blockers = items.filter((i) => i.blocking && i.state !== 'ok');
  return { ok, total: items.length, ready: blockers.length === 0, blockers };
}

/** A fictional MSME's profile, one item out of date so the desk has something to do. */
export const DEMO_PROFILE: ExporterProfile = {
  firm: 'Deccan Precision Components Pvt Ltd',
  iec: 'AAKCD4821K',
  gstin: '27AAKCD4821K1ZF',
  adCode: '06901234500018',
  rcmc: { council: 'Engineering export council', number: 'EEC/WR/26/04821', validTo: '2026-09-30' },
  lut: { arn: 'AD270426004821Q', fy: '2026-27' },
  udyam: 'UDYAM-MH-26-0048213',
};
