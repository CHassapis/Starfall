/**
 * The magic-item estimate's controls and list, shared by an encounter's Difficulty panel and the Encounter
 * calculator's Magic items tab (the data: use-item-estimate.ts).
 */
import { Fragment } from "react";
import { Input } from "@/components/ui/input";
import { itemLevels, RARITIES } from "@/lib/rules/encounter-difficulty";
import { cn } from "@/lib/utils";
import type { ItemEstimate } from "./use-item-estimate";

/** The levels each rarity is worth, and whether potions and scrolls count. */
export function ItemWeights({ estimate }: { estimate: ItemEstimate }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {RARITIES.map((r) => (
        <label key={r} className="inline-flex items-center gap-1 text-sm capitalize">
          {r}
          <Input
            aria-label={`Levels for a ${r} item`}
            inputMode="decimal"
            value={estimate.weights[r]}
            onChange={(e) => estimate.setWeight(r, Number(e.target.value.replace(/[^\d.]/g, "")) || 0)}
            className="h-9 w-14 px-1 text-center sm:h-8"
          />
        </label>
      ))}
      <label
        className={cn(
          "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm sm:min-h-8",
          estimate.consumables ? "border-primary/60 bg-primary/10" : "text-muted-foreground",
        )}
      >
        <input type="checkbox" checked={estimate.consumables} onChange={(e) => estimate.setConsumables(e.target.checked)} className="size-4 accent-current" />
        Count potions and scrolls
      </label>
    </div>
  );
}

/** Each character: level, what their items add, and every magic item with what it adds or why it doesn't. */
export function ItemEstimateList({ estimate }: { estimate: ItemEstimate }) {
  return (
    <ul className="space-y-1 text-sm">
      {estimate.held.map((h) => (
        <li key={h.member.characterId} className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium">{h.member.name}</span>
          {h.loading ? (
            <span className="text-muted-foreground">reading their items…</span>
          ) : (
            <>
              <span className="tabular-nums">
                level {h.member.level ?? "?"}
                {h.bonus > 0 ? ` + ${h.bonus} for items` : ""} → <strong>{h.effective}</strong>
              </span>
              <span className="text-xs text-muted-foreground">
                {h.unreadable
                  ? "their items could not be read (a locked player's character: unlock the player to count them)"
                  : h.items.length === 0
                  ? h.member.real
                    ? "no magic items"
                    : "added by level: no items to read"
                  : h.items.map((i, n) => {
                      const counted = itemLevels(i, estimate.weights, estimate.consumables);
                      return (
                        <Fragment key={n}>
                          {n > 0 && ", "}
                          <span className={cn(counted?.skipped && "line-through decoration-muted-foreground/60")}>
                            {i.name} ({i.rarity}
                            {counted?.skipped ? `, ${counted.skipped}` : `, +${counted?.levels ?? 0}`})
                          </span>
                        </Fragment>
                      );
                    })}
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
