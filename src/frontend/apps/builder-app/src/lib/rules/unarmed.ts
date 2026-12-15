/**
 * Bonuses to Unarmed Strikes from what the character wears and has.
 *
 * Aurora's content gives them three ways, and an item uses only one of them:
 * - a statistic the server adds up: "unarmed:attack" / "unarmed:damage" (Insignia of Claws), or
 *   "unarmed strike:attack" (the Unearthed Arcana Eldritch Claw Tattoo), which the server names "unarmed-strike:…";
 * - the item's +N enhancement with no rules behind it (Wraps of Unarmed Power, Dungeon Master's Guide 2024);
 * - only the item's text: "a +1 bonus to attack and damage rolls with unarmed strikes" (Tasha's Eldritch Claw
 *   Tattoo, Wraps of Unarmed Prowess).
 * An item that already gave a statistic is not counted again from its enhancement or its text.
 */

export interface UnarmedStatistic {
  groupName: string;
  totalValue: number;
  values?: { source?: string | null; displayName?: string | null; value: number }[] | null;
}

export interface UnarmedItem {
  /** what the player calls it ("Wraps of Unarmed Power, +2") */
  name: string;
  /** its name in the books, which the server's statistics name as their source */
  elementName: string;
  /** its rules apply now: equipped, and attuned when it needs attunement */
  active: boolean;
  /** a magic item's +N, when the item has one */
  enhancement?: number | null;
  /** a weapon or armor: its +N is for itself, not for unarmed strikes */
  weaponOrArmor?: boolean;
  html: string;
}

export interface UnarmedBonus {
  attack: number;
  damage: number;
  /** where each part comes from, for the attack's notes ("+2 Wraps of Unarmed Power, +2") */
  sources: { name: string; attack: number; damage: number }[];
}

const STAT_NAMES = ["unarmed", "unarmed-strike", "unarmed strike", "unarmed-strikes"];

// "+2 bonus to attack rolls and damage rolls made with your Unarmed Strikes", "+1 bonus to attack and damage rolls
// with unarmed strikes", "+1 bonus to the attack rolls and the damage rolls you make with unarmed strikes", "+1 bonus
// to the attack and damage rolls of your unarmed strikes"
const BOTH =
  /\+(\d+) bonus to (?:the )?attack (?:rolls )?and (?:the )?damage rolls (?:made |you make )?(?:with|of) (?:your )?unarmed strikes?/i;
const ATTACK_ONLY = /\+(\d+) bonus to (?:the )?attack rolls (?:made |you make )?(?:with|of) (?:your )?unarmed strikes?/i;
const DAMAGE_ONLY = /\+(\d+) bonus to (?:the )?damage rolls (?:made |you make )?(?:with|of) (?:your )?unarmed strikes?/i;

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** What an item's text says it adds to unarmed strikes, when it says so. */
export function unarmedFromText(html: string): { attack: number; damage: number } | null {
  const text = plain(html);
  const both = BOTH.exec(text);
  if (both) return { attack: Number(both[1]), damage: Number(both[1]) };
  const attack = Number(ATTACK_ONLY.exec(text)?.[1] ?? 0);
  const damage = Number(DAMAGE_ONLY.exec(text)?.[1] ?? 0);
  return attack || damage ? { attack, damage } : null;
}

export function unarmedBonus(statistics: readonly UnarmedStatistic[], items: readonly UnarmedItem[]): UnarmedBonus {
  const sources = new Map<string, { name: string; attack: number; damage: number }>();
  const add = (name: string, what: "attack" | "damage", value: number) => {
    if (!value) return;
    const s = sources.get(name) ?? { name, attack: 0, damage: 0 };
    s[what] += value;
    sources.set(name, s);
  };

  // the server's statistics, by where each value comes from
  const fromStats = new Set<string>();
  for (const what of ["attack", "damage"] as const) {
    const names = new Set(STAT_NAMES.map((n) => `${n}:${what}`));
    for (const group of statistics.filter((s) => names.has(s.groupName.toLowerCase()))) {
      const values = group.values?.length ? group.values : [{ source: "Other", displayName: null, value: group.totalValue }];
      for (const v of values) {
        const name = v.displayName || v.source || "Other";
        fromStats.add(name.toLowerCase());
        if (v.source) fromStats.add(v.source.toLowerCase());
        add(name, what, v.value);
      }
    }
  }

  // worn items whose bonus is not a statistic
  for (const item of items) {
    if (!item.active) continue;
    if (fromStats.has(item.elementName.toLowerCase()) || fromStats.has(item.name.toLowerCase())) continue;
    const text = unarmedFromText(item.html);
    const enhancement = !item.weaponOrArmor && item.enhancement && /unarmed strike/i.test(plain(item.html)) ? item.enhancement : 0;
    const found = text ?? (enhancement ? { attack: enhancement, damage: enhancement } : null);
    if (!found) continue;
    // two copies of one item do not stack
    if ([...sources.keys()].some((k) => same(k, item.name) || same(k, item.elementName))) continue;
    add(item.name, "attack", found.attack);
    add(item.name, "damage", found.damage);
  }

  const list = [...sources.values()];
  return { attack: list.reduce((n, s) => n + s.attack, 0), damage: list.reduce((n, s) => n + s.damage, 0), sources: list };
}
