/**
 * The homebrew monster form's challenge rating calculator: the 2014 Dungeon Master's Guide's "Creating a Monster"
 * method (lib/rules/monster-cr.ts), started from the stat block being written and changed by the DM. Only the CR it
 * hands back ("Use CR …") is saved with the monster; the calculator's own numbers last while the form is open.
 */
import { CalculatorIcon, ChevronDownIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HomebrewMonster } from "@/lib/rules/homebrew";
import { challengeRating, crStep, damageOptions, damagePerRound, settledCr, startingInput, type CrInput } from "@/lib/rules/monster-cr";
import { cn } from "@/lib/utils";

type Toggle = "resistances" | "immunities" | "vulnerabilities" | "fliesAndRanged" | "magicResistance" | "usesSaves";
type Amount = "savingThrows" | "legendaryResistances" | "attackBonus" | "saveDc" | "extraHp" | "extraAc" | "extraAttack";

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "±0");
const number = (text: string, min: number, max: number) => {
  const n = Number(text.replace(/[−–]/g, "-").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
};

function Check({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm sm:min-h-8">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0" />
      <span>{children}</span>
    </label>
  );
}

function Amount({ label, value, onChange, min = 0, max = 99, hint }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; hint?: string }) {
  // the text as typed while the field is in use ("", "-" on the way to a number); the number follows each good value
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <Input
        aria-label={label}
        inputMode={min < 0 ? "text" : "numeric"}
        value={text ?? String(value)}
        onChange={(e) => {
          setText(e.target.value);
          if (/\d/.test(e.target.value)) onChange(number(e.target.value, min, max));
        }}
        onBlur={() => setText(null)}
        className="h-9 w-16 px-1 text-center sm:h-8"
      />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

export function HomebrewCrCalculator({
  monster,
  onUse,
  defaultOpen = false,
  useLabel = "Use CR",
}: {
  monster: HomebrewMonster;
  /** hands the worked-out CR back (the form's field, or the monster saved with it) */
  onUse?: (cr: string) => void;
  defaultOpen?: boolean;
  useLabel?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // what the DM changed; everything else follows the stat block as it is written
  const [changed, setChanged] = useState<Partial<Pick<CrInput, Toggle | Amount>>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [extraDamage, setExtraDamage] = useState(0);

  const options = useMemo(() => damageOptions(monster), [monster]);
  const start = useMemo(() => startingInput(monster, options), [monster, options]);
  const perRound = (key: string, fallback: number) => counts[key] ?? fallback;
  const input: CrInput = {
    ...start,
    ...changed,
    damagePerRound: damagePerRound(options, (o) => perRound(o.key, o.perRound)) + extraDamage,
  };
  const result = challengeRating(input);
  // the CR to hand back: the one that stays when it is the aim (the adjustments are sized by the aim)
  const settled = settledCr(input);
  const set = <K extends Toggle | Amount>(key: K, value: CrInput[K]) => setChanged((c) => ({ ...c, [key]: value }));
  const formCr = crStep(monster.cr) !== null ? monster.cr.trim() : null;

  return (
    <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} className="group rounded-md border border-dashed p-3 sm:col-span-2">
      <summary className="flex cursor-pointer select-none list-none flex-wrap items-center gap-2 text-sm font-medium">
        <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
        <CalculatorIcon className="size-4 text-muted-foreground" /> Work out the challenge rating
        <span className="text-xs font-normal text-muted-foreground">
          (2014 guide's method: CR {settled}
          {formCr && formCr !== settled ? `, the form says ${formCr}` : ""})
        </span>
      </summary>
      {open && (
        <div className="mt-3 space-y-4">
          <p className="text-xs text-muted-foreground">
            The 2014 Dungeon Master's Guide's "Creating a Monster": a defensive CR from hit points and armor class, an offensive CR from damage per round and attack bonus
            (or save DC), and their average. The 2024 guide has no such method. The starting values are read from the stat block; change any of them. Nothing here is saved
            except the CR, if you use it. The guide's last word: playtest it.
          </p>

          <section className="space-y-2" aria-labelledby="cr-defense">
            <h4 id="cr-defense" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Defense
            </h4>
            <p className="text-sm">
              {monster.hp} hit points, armor class {monster.ac} (from the form). Adjustments sized for CR {result.expected.cr}{" "}
              <span className="text-muted-foreground">
                ({result.expected.from === "form" ? "the CR you aim for, in the form" : "what its hit points suggest; type a CR in the form to aim for one"})
              </span>
            </p>
            <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <Check on={input.resistances} onChange={(on) => set("resistances", on)}>
                Resistant to several damage types (bludgeoning, piercing and slashing especially)
              </Check>
              <Check on={input.immunities} onChange={(on) => set("immunities", on)}>
                Immune to several damage types
              </Check>
              <Check on={input.vulnerabilities} onChange={(on) => set("vulnerabilities", on)}>
                Vulnerable to several common damage types
              </Check>
              <Check on={input.fliesAndRanged} onChange={(on) => set("fliesAndRanged", on)}>
                Flies and deals damage at range (counts up to CR 10)
              </Check>
              <Check on={input.magicResistance} onChange={(on) => set("magicResistance", on)}>
                Magic Resistance
              </Check>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Amount label="Saving throw bonuses" value={input.savingThrows} max={6} onChange={(n) => set("savingThrows", n)} hint="3–4: +2 armor class, 5 or more: +4" />
              <Amount label="Legendary Resistance uses a day" value={input.legendaryResistances} max={9} onChange={(n) => set("legendaryResistances", n)} />
              <Amount
                label="More effective hit points"
                value={input.extraHp}
                min={-999}
                max={999}
                onChange={(n) => set("extraHp", n)}
                hint="Other features (Monster Features table): Regeneration 3 × its regain, Undead Fortitude or Relentless 7–28 by CR…"
              />
              <Amount
                label="More effective armor class"
                value={input.extraAc}
                min={-10}
                max={10}
                onChange={(n) => set("extraAc", n)}
                hint="Parry, Stench, Web +1; Superior Invisibility +2; Nimble Escape, Shadow Stealth +4…"
              />
            </div>
          </section>

          <section className="space-y-2" aria-labelledby="cr-offense">
            <h4 id="cr-offense" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Offense
            </h4>
            {options.length === 0 ? (
              <p className="text-sm text-muted-foreground">No damage found in its actions; give its damage per round below.</p>
            ) : (
              <ul className="space-y-1">
                {options.map((o) => (
                  <li key={o.key} className="flex flex-wrap items-center gap-2 text-sm">
                    <Input
                      aria-label={`${o.name}: uses a round`}
                      inputMode="numeric"
                      value={perRound(o.key, o.perRound)}
                      onChange={(e) => setCounts({ ...counts, [o.key]: number(e.target.value, 0, 9) })}
                      className="h-9 w-12 px-1 text-center sm:h-8"
                    />
                    <span>×</span>
                    <span className="font-medium">{o.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {o.average} damage
                      {o.attackBonus !== undefined ? `, ${signed(o.attackBonus)} to hit` : ""}
                      {o.dc !== undefined ? `, DC ${o.dc}` : ""}
                      {o.limit ? ` · ${o.limit}` : ""}
                      {o.section !== "action" ? ` · ${o.section === "bonus" ? "bonus action" : o.section}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Amount
              label="More damage a round"
              value={extraDamage}
              min={-999}
              max={999}
              onChange={setExtraDamage}
              hint="Auras, legendary actions, riders. A breath weapon hits two targets that fail; damage that changes by round: the average of the first three rounds."
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Amount label="Attack bonus (the one used most)" value={input.attackBonus} min={-5} max={30} onChange={(n) => set("attackBonus", n)} />
              <Amount label="Save DC (the one used most)" value={input.saveDc} max={40} onChange={(n) => set("saveDc", n)} />
              <Amount
                label="More effective attack bonus"
                value={input.extraAttack}
                min={-10}
                max={10}
                onChange={(n) => set("extraAttack", n)}
                hint="Pack Tactics, Ambusher +1; Blood Frenzy, Nimble Escape +4…"
              />
              <Check on={input.usesSaves} onChange={(on) => set("usesSaves", on)}>
                It relies on saving throws more than attacks (use the save DC)
              </Check>
            </div>
          </section>

          <section aria-live="polite" className="space-y-2 rounded-md border p-2.5">
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <p className="font-medium">Defensive CR {result.defensive.cr}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {result.defensive.hp} effective hit points: CR {result.defensive.hpCr}; armor class {result.defensive.ac} against its {result.defensive.expectedAc}:{" "}
                  {result.defensive.steps === 0 ? "no change" : `${signed(result.defensive.steps)}`}
                </p>
                {result.defensive.notes.length > 0 && <p className="text-xs text-muted-foreground">{result.defensive.notes.join("; ")}</p>}
              </div>
              <div>
                <p className="font-medium">Offensive CR {result.offensive.cr}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {result.offensive.damage} damage a round: CR {result.offensive.damageCr}; {result.offensive.uses}{" "}
                  {result.offensive.uses === "attack bonus" ? signed(result.offensive.value) : result.offensive.value} against its{" "}
                  {result.offensive.uses === "attack bonus" ? signed(result.offensive.expectedValue) : result.offensive.expectedValue}:{" "}
                  {result.offensive.steps === 0 ? "no change" : signed(result.offensive.steps)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-semibold")}>Challenge rating {result.final}</span>
              {onUse && (
                <Button size="sm" variant="outline" disabled={formCr === settled} onClick={() => onUse(settled)}>
                  {formCr === settled ? `The form says CR ${settled}` : `${useLabel} ${settled}`}
                </Button>
              )}
              {settled !== result.final && (
                <p className="basis-full text-xs text-muted-foreground">
                  Aimed at CR {result.final} instead, the adjustments sized by the aim change, and it settles at CR {settled}: that's the one to use.
                </p>
              )}
              {Object.keys(changed).length + Object.keys(counts).length > 0 || extraDamage !== 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setChanged({});
                    setCounts({});
                    setExtraDamage(0);
                  }}
                >
                  Back to the stat block's values
                </Button>
              ) : null}
            </div>
          </section>
        </div>
      )}
    </details>
  );
}
