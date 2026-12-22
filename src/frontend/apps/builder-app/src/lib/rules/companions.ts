/**
 * A character's Aurora companions (a "Companion" element chosen in the build: the 2024 Beast Master's beast, a
 * Vestige Patron's vestige, a homunculus), with the figures the server works out for them. Aurora gives a companion
 * its figures as statistics on the character ("companion:ac", "companion:hp:max", "companion:speed",
 * "companion:speed:fly", "companion:proficiency"); its stat block's words (size, type, senses, the ids of its traits
 * and actions) are the element's setters.
 */

export interface CompanionElement {
  id: string;
  name: string;
  type: string;
  source: string | null;
  description: string;
  setters: Record<string, string>;
}

export interface SheetCompanion {
  elementId: string;
  name: string;
  source: string | null;
  /** "Small Celestial, Neutral" */
  kind: string;
  /** worked-out figures, or the stat block's words when the server has none ("13 + your Charisma modifier") */
  armorClass: number | string | null;
  hitPoints: number | string | null;
  speed: string | null;
  proficiencyBonus: number | null;
  senses: string | null;
  languages: string | null;
  resistances: string | null;
  immunities: string | null;
  conditionImmunities: string | null;
  /** Aurora ids of its traits and actions (resolve them to read their texts) */
  traitIds: string[];
  actionIds: string[];
  description: string;
}

const ids = (value: string | undefined) => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const text = (value: string | undefined) => (value && value.trim() ? value.trim() : null);

/**
 * The companions among a character's registered elements. `stat` reads a worked-out statistic by its sheet name
 * ("companion:hp:max"): Aurora keeps one set of companion statistics per character, so with two companions both show
 * the same figures (as in Aurora); a statistic of 0 or none falls back to the stat block's words.
 */
export function companionsOf(elements: CompanionElement[], stat: (name: string) => number | undefined): SheetCompanion[] {
  return elements
    .filter((e) => e.type === "Companion")
    .map((e) => {
      const s = e.setters ?? {};
      const figure = (name: string, words: string | undefined) => {
        const v = stat(name);
        return v && v > 0 ? v : text(words);
      };
      const walk = stat("companion:speed");
      const fly = stat("companion:speed:fly");
      const swim = stat("companion:speed:swim");
      const climb = stat("companion:speed:climb");
      const speeds = [
        walk ? `${walk} ft.` : null,
        fly ? `fly ${fly} ft.` : null,
        swim ? `swim ${swim} ft.` : null,
        climb ? `climb ${climb} ft.` : null,
      ].filter(Boolean);
      const pb = stat("companion:proficiency");
      return {
        elementId: e.id,
        name: e.name,
        source: e.source,
        kind: [[text(s.size), text(s.type)].filter(Boolean).join(" "), text(s.alignment)].filter(Boolean).join(", "),
        armorClass: figure("companion:ac", s.ac),
        hitPoints: figure("companion:hp:max", s.hp),
        speed: speeds.length ? speeds.join(", ") : text(s.speed),
        proficiencyBonus: pb && pb > 0 ? pb : null,
        senses: text(s.senses),
        languages: text(s.languages),
        resistances: text(s.resistances),
        immunities: text(s.immunities),
        conditionImmunities: text(s.conditionImmunities),
        traitIds: ids(s.traits),
        actionIds: ids(s.actions),
        description: e.description ?? "",
      };
    });
}

/** One line for a fight's note: "AC 15 · HP 44 · 5 ft., fly 30 ft. · PB +4". */
export function companionSummary(c: SheetCompanion): string {
  return [
    c.armorClass !== null ? `AC ${c.armorClass}` : null,
    c.hitPoints !== null ? `HP ${c.hitPoints}` : null,
    c.speed,
    c.proficiencyBonus ? `PB +${c.proficiencyBonus}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
