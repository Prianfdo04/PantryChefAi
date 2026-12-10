import { shoppingListRepository } from "../repositories/shoppingListRepository";
import { normalizeName, normalizeUnit } from "../utils/normalize";
import type { ShoppingListItem } from "../../../shared/types";

export interface ShoppingItemInput {
  name: string;
  quantity: number;
  unit: string;
  sourceRecipe?: string;
}

export const shoppingListService = {
  /** Lists all shopping list items for a userId. */
  async listItems(userId: string): Promise<ShoppingListItem[]> {
    return shoppingListRepository.findByUserId(userId);
  },

  /**
   * Deduplicates incoming items in-memory first by normalizedName, then upserts
   * into MongoDB shopping_lists scoped by userId.
   */
  async addDeduplicatedItems(
    userId: string,
    items: ShoppingItemInput[]
  ): Promise<ShoppingListItem[]> {
    if (items.length === 0) return [];

    const dedupMap = new Map<
      string,
      {
        name: string;
        normalizedName: string;
        quantity: number;
        unit: string;
        sourceRecipe?: string;
      }
    >();

    for (const raw of items) {
      const normalized = normalizeName(raw.name);
      if (!normalized) continue;
      const unit = normalizeUnit(raw.unit || "pcs");
      const qty = Math.max(0.1, Number(raw.quantity) || 1);
      const existing = dedupMap.get(normalized);

      if (!existing) {
        dedupMap.set(normalized, {
          name: raw.name.trim(),
          normalizedName: normalized,
          quantity: Number(qty.toFixed(2)),
          unit,
          sourceRecipe: raw.sourceRecipe,
        });
      } else if (existing.unit === unit) {
        existing.quantity = Number((existing.quantity + qty).toFixed(2));
      }
    }

    return shoppingListRepository.upsertDeduplicated(
      userId,
      Array.from(dedupMap.values())
    );
  },

  /** Updates checked state on a shopping list item. */
  async toggleChecked(
    userId: string,
    id: string,
    checked: boolean
  ): Promise<boolean> {
    return shoppingListRepository.setChecked(userId, id, checked);
  },

  /** Removes an item from the user's shopping list. */
  async deleteItem(userId: string, id: string): Promise<boolean> {
    return shoppingListRepository.deleteById(userId, id);
  },
};
