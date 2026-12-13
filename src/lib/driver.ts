/**
 * The driver's magic link (doc §5.6): three big buttons, a geofence on the gate-in
 * photo, a link that expires, and the page in the driver's own language.
 */
import { haversineKm, type LatLon } from './geo';

/** JNPT Gate 4 and the radius inside which a gate-in photo is accepted. */
export const GATE4: LatLon = [18.9496, 72.9511];
export const FENCE_KM = 0.5;

export function geofence(pos: LatLon, gate: LatLon = GATE4, radiusKm = FENCE_KM) {
  const km = haversineKm(pos, gate);
  return { inside: km <= radiusKm, km };
}

/** A trip link is signed for 72 hours (a JWT in production). */
export const LINK_TTL_H = 72;
export function linkLeft(issuedMs: number, now: number) {
  const h = LINK_TTL_H - (now - issuedMs) / 3_600_000;
  return { valid: h > 0, hours: Math.max(0, h) };
}

export type Lang = 'en' | 'hi' | 'mr';
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'EN' },
  { id: 'hi', label: 'हिं' },
  { id: 'mr', label: 'मरा' },
];

export type StuckReason = 'breakdown' | 'traffic' | 'check' | 'queue' | 'papers';
export const STUCK_REASONS: StuckReason[] = ['breakdown', 'traffic', 'check', 'queue', 'papers'];

const T = {
  departed: { en: 'Departed', hi: 'निकल गया', mr: 'निघालो' },
  atGate: { en: 'I’m at Gate 4', hi: 'मैं गेट 4 पर हूँ', mr: 'मी गेट 4 वर आहे' },
  stuck: { en: 'I’m stuck', hi: 'मैं फँस गया हूँ', mr: 'मी अडकलो आहे' },
  photo: { en: 'Take the gate-in photo', hi: 'गेट-इन फोटो लें', mr: 'गेट-इन फोटो काढा' },
  why: { en: 'What is the problem?', hi: 'क्या दिक्कत है?', mr: 'काय अडचण आहे?' },
  told: { en: 'Everyone on this trip has been told, with your location.', hi: 'आपकी लोकेशन के साथ सबको खबर दे दी गई है।', mr: 'तुमच्या लोकेशनसह सर्वांना कळवले आहे.' },
  outside: { en: 'You are outside the gate area. The photo is accepted only at Gate 4.', hi: 'आप गेट क्षेत्र से बाहर हैं। फोटो केवल गेट 4 पर ही मान्य है।', mr: 'तुम्ही गेट परिसराबाहेर आहात. फोटो फक्त गेट 4 वरच स्वीकारला जातो.' },
  away: { en: 'from Gate 4', hi: 'गेट 4 से दूर', mr: 'गेट 4 पासून दूर' },
  breakdown: { en: 'Breakdown', hi: 'गाड़ी खराब', mr: 'गाडी बंद पडली' },
  traffic: { en: 'Traffic jam', hi: 'जाम', mr: 'वाहतूक कोंडी' },
  check: { en: 'Police or RTO check', hi: 'पुलिस/आरटीओ जाँच', mr: 'पोलीस/आरटीओ तपासणी' },
  queue: { en: 'Queue at the gate', hi: 'गेट पर लाइन', mr: 'गेटवर रांग' },
  papers: { en: 'Problem with papers', hi: 'कागज़ में दिक्कत', mr: 'कागदपत्रात अडचण' },
  done: { en: 'Done', hi: 'हो गया', mr: 'झाले' },
} as const;

export type Phrase = keyof typeof T;
export const say = (key: Phrase, lang: Lang) => T[key][lang];

/** Reason text for the other seats, always in English on the record. */
export const reasonText = (r: StuckReason) => T[r].en;
