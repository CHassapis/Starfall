import { BrainIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { pendingConcentrationSaves, resolveConcentrationSave, type CombatState } from "@/lib/rules/battle";

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * The concentration saves a character still has to make (a hit while concentrating, from the DM or the player's own
 * damage), oldest first: roll it here (d20 + the Constitution save) or say how it went after rolling at the table.
 * Kept, it goes; failed, concentration ends with what the spell does. Shown in the Battle view and the play sheet.
 */
export function ConcentrationPrompt({ state, conSave, update }: { state: CombatState; conSave: number; update: (change: (c: CombatState) => CombatState) => void }) {
  const pending = pendingConcentrationSaves(state);
  const [rolled, setRolled] = useState<{ d20: number; total: number } | null>(null);
  if (pending.length === 0) return null;
  const save = pending[0];
  const resolve = (kept: boolean) => {
    setRolled(null);
    update((c) => resolveConcentrationSave(c, kept));
  };
  return (
    <section role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-400/60 bg-violet-500/10 p-3 text-sm">
      <BrainIcon className="size-4 text-violet-500" />
      <span className="font-medium">
        Concentration on {state.concentration}: Constitution save DC {save.dc}
        {pending.length > 1 ? ` (${pending.length} to make)` : ""}
      </span>
      <span className="text-muted-foreground">your save {signed(conSave)}</span>
      <span className="flex-1" />
      {rolled ? (
        <>
          <span className="font-mono">
            d20 {rolled.d20} {signed(conSave)} = <span className="font-semibold">{rolled.total}</span>: {rolled.total >= save.dc ? "kept" : "lost"}
          </span>
          <Button size="sm" onClick={() => resolve(rolled.total >= save.dc)}>
            OK
          </Button>
        </>
      ) : (
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const d20 = 1 + Math.floor(Math.random() * 20);
              setRolled({ d20, total: d20 + conSave });
            }}
          >
            Roll
          </Button>
          <Button size="sm" variant="outline" onClick={() => resolve(true)}>
            Kept it
          </Button>
          <Button size="sm" variant="outline" onClick={() => resolve(false)}>
            Lost it
          </Button>
        </>
      )}
    </section>
  );
}
