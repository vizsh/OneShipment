/**
 * The last check on the local model's words: every money figure it writes must be one
 * the seat's facts contain. A small model can borrow a number from its worked examples
 * or make one up; either way the figure is struck out before it is shown, and the
 * answer says so. (Secrets are masked separately by redact().)
 */
const MONEY = /(?:[₹$€£]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakh|crore|m|million))?|\d[\d,]*(?:\.\d+)?\s?(?:USD|INR|EUR|rupees))/gi;

const digits = (s: string) => s.replace(/[^\d.]/g, '').replace(/\.0+$/, '');

export function knownFigures(facts: string): Set<string> {
  const out = new Set<string>();
  for (const m of facts.matchAll(MONEY)) out.add(digits(m[0]));
  return out;
}

export const STRUCK = '▇▇▇▇';

/** Replaces money figures not found in the facts. Returns the text and how many it struck. */
export function strikeUnknownFigures(text: string, known: Set<string>): { text: string; struck: number } {
  let struck = 0;
  const out = text.replace(MONEY, (m) => {
    if (known.has(digits(m))) return m;
    struck++;
    return STRUCK;
  });
  return { text: out, struck };
}
