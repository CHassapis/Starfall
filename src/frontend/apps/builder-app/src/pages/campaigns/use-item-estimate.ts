/**
 * The magic-item estimate's data (not a rule from either Dungeon Master's Guide): each magic item a character carries
 * counts as part of a level, by rarity, with weights the DM sets (kept in this browser). The controls and list that
 * show it are in item-estimate.tsx.
 */
import { useQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { useItemCatalog } from "@/lib/api/items";
import { DEFAULT_ITEM_WEIGHTS, effectiveLevel, itemBonus, type HeldItem, type Rarity } from "@/lib/rules/encounter-difficulty";
import type { Inventory } from "@/lib/rules/items";

const WEIGHTS_KEY = "starlights.encounter-item-weights";
const CONSUMABLE = /^(potions?|scrolls?|spell scrolls?|ammunition|poisons?|explosives?)$/i;

function storedWeights(): Record<Rarity, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(WEIGHTS_KEY) ?? "null") as Partial<Record<Rarity, number>> | null;
    return { ...DEFAULT_ITEM_WEIGHTS, ...(saved ?? {}) };
  } catch {
    return { ...DEFAULT_ITEM_WEIGHTS };
  }
}

/** A character the estimate counts; `real` false for one added by level only (no items to read). */
export interface EstimatedCharacter {
  characterId: string;
  name: string;
  level: number | null;
  real: boolean;
}

export interface ItemEstimate {
  /** `unreadable`: the server would not give their items (a locked player's character, or it is gone): counted without items. */
  held: { member: EstimatedCharacter; items: HeldItem[]; bonus: number; effective: number; loading: boolean; unreadable: boolean }[];
  weights: Record<Rarity, number>;
  setWeight: (rarity: Rarity, value: number) => void;
  consumables: boolean;
  setConsumables: (on: boolean) => void;
}

/** Reads what each character carries (only while `enabled`) and works out their levels with items. */
export function useItemEstimate(team: EstimatedCharacter[], enabled: boolean): ItemEstimate {
  const [weights, setWeights] = useState<Record<Rarity, number>>(storedWeights);
  const [consumables, setConsumables] = useState(false);
  const catalog = useItemCatalog();
  const inventories = useQueries({
    queries: team.map((m) => ({
      queryKey: ["inventory", m.characterId],
      queryFn: () => apiClient.get<Inventory>(`/api/characters/${m.characterId}/inventory`),
      enabled: enabled && m.real,
    })),
  });
  const byId = useMemo(() => new Map((catalog.data?.items ?? []).map((i) => [i.id, i])), [catalog.data]);
  const held = team.map((m, i) => {
    const inv = inventories[i]?.data;
    const items: HeldItem[] = (inv?.items ?? []).flatMap((e) => {
      const info = e.elementId ? byId.get(e.elementId) : undefined;
      const rarity = info?.magic?.rarity ?? e.custom?.rarity ?? null;
      if (!rarity || rarity.toLowerCase() === "none") return [];
      const consumable = (info?.categories ?? []).some((c) => CONSUMABLE.test(c)) || /^(potion|scroll)\b/i.test(info?.name ?? e.name ?? "");
      const unattuned = (!!info?.magic?.attunement || !!e.custom?.attunement) && !e.attuned;
      return [{ name: e.name ?? info?.name ?? "an item", rarity, stored: !!e.stored, consumable, unattuned }];
    });
    const bonus = itemBonus(items, weights, consumables);
    return { member: m, items, bonus, effective: effectiveLevel(m.level ?? 0, bonus), loading: enabled && !!inventories[i]?.isLoading, unreadable: enabled && m.real && !!inventories[i]?.isError };
  });

  const setWeight = (rarity: Rarity, value: number) => {
    const next = { ...weights, [rarity]: Math.max(0, Math.min(5, value)) };
    setWeights(next);
    try {
      localStorage.setItem(WEIGHTS_KEY, JSON.stringify(next));
    } catch {
      // private window: the weights last for this page only
    }
  };
  return { held, weights, setWeight, consumables, setConsumables };
}

export const ESTIMATE_NOTE =
  "Each magic item a character carries counts as part of a level, by rarity. Stored items, and items that need attunement they haven't attuned to, never count. The levels go into the same tables. It is a rough guide for well-equipped parties, set by you; the official result doesn't change.";
