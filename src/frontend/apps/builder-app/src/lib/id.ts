/**
 * Identifiers made in the browser (inventory entries, custom attacks, companions, resources, combatants).
 *
 * `crypto.randomUUID()` exists only in secure contexts (https, localhost), so on a plain-http LAN address it is
 * missing and code that called it failed. `crypto.getRandomValues()` is available in every context, so the fallback
 * builds an RFC 4122 version-4 UUID from it. Only a browser with no Web Crypto at all gets a time-and-Math.random id;
 * none of these identifiers guards anything (the server checks access), they only keep entries apart.
 *
 * Adapted from AutomaticPotato/Starfall e2b1e2d7ca7cc7e36d80836eaa2e21e131105b93 (Jeroen Jonker, MIT).
 */

type CryptoLike = { randomUUID?: () => string; getRandomValues?: <T extends ArrayBufferView>(array: T) => T };
const cryptoApi = (): CryptoLike | undefined => (globalThis as { crypto?: CryptoLike }).crypto;

/** Random bytes from Web Crypto, or null when the browser has none. */
function randomBytes(count: number): Uint8Array | null {
  const c = cryptoApi();
  if (!c?.getRandomValues) return null;
  return c.getRandomValues(new Uint8Array(count));
}

/** A version-4 UUID ("1b4e28ba-2fa1-41d2-883f-0016d3cca427"), in any browser context. */
export function newId(): string {
  const c = cryptoApi();
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const b = randomBytes(16);
  if (b) {
    b[6] = (b[6] & 0x0f) | 0x40; // version 4
    b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/** A short random token of lowercase letters and digits, for ids kept in a compact form (combatants, resources). */
export function randomToken(length: number): string {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  const b = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[(b ? b[i] : Math.floor(Math.random() * 256)) % 36];
  return out;
}
