import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  BONUS_COUNT_MAX,
  BONUS_MAX,
  BONUS_PRESETS,
  BONUS_STATS,
  applyPreset,
  bonusName,
  describeBonus,
  removeBonus,
  setBonus,
  type BonusPreset,
  type CustomItemBonus,
} from "@/lib/rules/custom-bonuses";

const GROUPS = [...new Set(BONUS_STATS.map((s) => s.group))];
const PRESET_PREFIX = "preset:";

/**
 * The bonuses of a homebrew item ("+5 Deception", "+1 to all saving throws"): the ones it has, each with its value,
 * and a row to add one (or a shortcut that writes many). The sheet applies them while the item is active.
 */
export function CustomBonusesEditor({ value, onChange, attunement }: { value: CustomItemBonus[] | null | undefined; onChange: (bonuses: CustomItemBonus[]) => void; attunement?: boolean }) {
  const bonuses = value ?? [];
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState(1);
  const valid = !!what;

  function add() {
    if (!valid) return;
    onChange(what.startsWith(PRESET_PREFIX) ? applyPreset(bonuses, what.slice(PRESET_PREFIX.length) as BonusPreset, amount) : setBonus(bonuses, what, amount));
    setWhat("");
  }

  return (
    <div className="space-y-2 text-sm" aria-label="Bonuses">
      <p className="text-xs text-muted-foreground">
        What it adds to the sheet {attunement ? "while worn and attuned" : "while equipped or worn"}, the same way an item from the books does. Ability checks without a skill (a plain Strength check) are not on the sheet: "all ability checks" covers every skill and initiative.
      </p>
      {bonuses.length > 0 && (
        <ul className="space-y-1">
          {bonuses.map((b) => (
            <li key={b.stat} className="flex items-center gap-2 rounded-md bg-muted/30 px-2 py-1">
              <span className="min-w-0 flex-1 truncate">{bonusName(b.stat)}</span>
              <ValueSelect label={`Value of ${describeBonus(b)}`} value={b.value} onChange={(v) => onChange(setBonus(bonuses, b.stat, v))} />
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${describeBonus(b)}`} onClick={() => onChange(removeBonus(bonuses, b.stat))}>
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Bonus to" value={what} onChange={(e) => setWhat(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2">
          <option value="">Add a bonus to…</option>
          <optgroup label="Shortcuts">
            {Object.entries(BONUS_PRESETS).map(([key, preset]) => (
              <option key={key} value={`${PRESET_PREFIX}${key}`}>
                {preset.label}
              </option>
            ))}
          </optgroup>
          {GROUPS.map((group) => (
            <optgroup key={group} label={group}>
              {BONUS_STATS.filter((s) => s.group === group).map((s) => (
                <option key={s.stat} value={s.stat}>
                  {bonusName(s.stat)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <ValueSelect label="Bonus" value={amount} onChange={setAmount} />
        <Button type="button" size="sm" variant="outline" disabled={!valid || bonuses.length >= BONUS_COUNT_MAX} onClick={add}>
          <PlusIcon /> Add
        </Button>
      </div>
    </div>
  );
}

const VALUES = Array.from({ length: BONUS_MAX * 2 + 1 }, (_, i) => i - BONUS_MAX).filter((v) => v !== 0);

/** -10 to +10 (no 0: remove the bonus instead). */
function ValueSelect({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-16 rounded-md border bg-background px-1 text-center">
      {VALUES.map((v) => (
        <option key={v} value={v}>
          {v > 0 ? `+${v}` : v}
        </option>
      ))}
    </select>
  );
}
