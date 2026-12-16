/**
 * Spells a character can cast without a spell slot a limited number of times, read from the feature that grants them:
 * - a species', feat's or background's spells (Player's Handbook 2024 species and Magic Initiate, Tasha's Fey Touched,
 *   Monsters of the Multiverse: "You can cast it once without a spell slot, and you regain the ability to cast it in
 *   that way when you finish a Long Rest. You can also cast the spell using any spell slots you have"; 2014: "you can
 *   cast it once with this trait … until you finish a long rest");
 * - Mystic Arcanum (Warlock 11, 13, 15, 17, both editions): each arcanum spell once without a spell slot per long rest,
 *   and never with a slot.
 * Each such spell has its own uses, kept in the combat state's `uses` under `spell:<name>` like a feature's, and comes
 * back with the rest the text names.
 */

export interface FreeCast {
  /** free casts per rest */
  uses: number;
  recharge: "short" | "long";
  /** whether the spell can also be cast with spell slots (not Mystic Arcanum) */
  slots: boolean;
  /** a Mystic Arcanum spell */
  arcanum?: boolean;
}

/** Where a spell's spent free casts are kept in the combat state's uses. */
export const freeCastKey = (spellName: string) => `spell:${spellName}`;

/** The usage line a free cast reads as, in the sheet's words ("1/Long Rest"). */
export const freeCastUsage = (f: FreeCast) => `${f.uses}/${f.recharge === "short" ? "Short Rest" : "Long Rest"}`;

/** Mystic Arcanum: one cast per long rest, no slot ever. */
export const ARCANUM: FreeCast = { uses: 1, recharge: "long", slots: false, arcanum: true };

// the books' ways of saying a granted spell is cast without a slot
const FREE =
  /without (?:expending |using )?a spell slot|with this trait|once per (?:long rest|day)|once at its lowest level|regain the ability to cast|(?:cast|use) (?:it|this spell|the spell|that spell|them|each(?: of these spells)?|either(?: of these spells)?) once\b/i;
const SHORT = /(?:finish|after) a short (?:or long )?rest/i;
const WORDS: Record<string, number> = { once: 1, twice: 2, "three times": 3 };

/**
 * The free casts a granting feature's text gives its spells (the nearest text that speaks of them first), or null
 * when none says so: the spell is then cast with slots only, as before.
 */
export function freeCastFrom(texts: readonly string[], proficiencyBonus: number): FreeCast | null {
  for (const text of texts) {
    if (!text || !FREE.test(text)) continue;
    // the sentences about casting this way decide the rest and the number of uses
    const about = text.split(/(?<=[.!?])\s+/).filter((s) => /cast|regain|once|twice|times/i.test(s));
    const said = about.join(" ");
    const recharge = SHORT.test(said) ? "short" : "long";
    // "a number of times equal to your Proficiency Bonus", or the sheet's "{{proficiency}} times per Long Rest"
    const uses = /a number of times equal to your proficiency bonus|\{\{\s*proficiency\s*\}\}\s+times/i.test(said)
      ? Math.max(1, proficiencyBonus)
      : Number(said.match(/\b([2-9]) times\b/)?.[1] ?? 0) ||
        (Object.entries(WORDS).find(([w]) => new RegExp(`\\b${w}\\b`, "i").test(said) && w !== "once")?.[1] ?? 1);
    return { uses, recharge, slots: true };
  }
  return null;
}
