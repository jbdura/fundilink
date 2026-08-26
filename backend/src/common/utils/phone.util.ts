/**
 * Normalises a raw phone number to E.164 format.
 *
 * Handles the three common formats sent by Africa's Talking and entered
 * by artisans on feature-phone keypads:
 *
 *   "+254712345678" → "+254712345678"  (already E.164, pass-through)
 *   "254712345678"  → "+254712345678"  (missing leading +)
 *   "0712345678"    → "+254712345678"  (local Kenyan format)
 *
 * Extend the country-code logic here when expanding beyond Kenya.
 */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('254')) return `+${digits}`;
  if (digits.startsWith('0')) return `+254${digits.slice(1)}`;
  return `+${digits}`;
}
