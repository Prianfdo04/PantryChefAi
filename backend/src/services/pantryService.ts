import { pantryRepository } from "../repositories/pantryRepository";
import { normalizeName, normalizeUnit } from "../utils/normalize";
import type { PantryItem } from "../../../shared/types";

export interface AddPantryItemInput {
  userId: string;
  name: string;
  quantity: number;
  unit: string;
  category?: string;
  expiryDate?: string | null;
}

export interface CompactPantryItem {
  name: string;
  normalizedName: string;
  quantity: number;
  unit: string;
  expiryDate: string | null;
}

function sortBySoonestExpiry(items: PantryItem[]): PantryItem[] {
  return [...items].sort((a, b) => {
    if (a.expiryDate && b.expiryDate) {
      return a.expiryDate.localeCompare(b.expiryDate);
    }
    if (a.expiryDate) return -1;
    if (b.expiryDate) return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export const pantryService = {
  /** Returns all pantry items for a user, sorted by soonest expiry date first. */
  async listPantry(userId: string): Promise<PantryItem[]> {
    const items = await pantryRepository.findByUserId(userId);
    return sortBySoonestExpiry(items);
  },

  /** Returns token-lean pantry fields for Gemini tool responses. */
  async listCompactPantry(
    userId: string,
    includeExpired = true
  ): Promise<CompactPantryItem[]> {
    const items = await this.listPantry(userId);
    const today = new Date().toISOString().slice(0, 10);

    return items
      .filter((item) => {
        if (includeExpired || !item.expiryDate) return true;
        return item.expiryDate >= today;
      })
      .map((item) => ({
        name: item.name,
        normalizedName: item.normalizedName,
        quantity: item.quantity,
        unit: item.unit,
        expiryDate: item.expiryDate ?? null,
      }));
  },

  /** Normalizes ingredient name/unit and stores a new pantry item. */
  async addPantryItem(input: AddPantryItemInput): Promise<PantryItem> {
    const now = new Date().toISOString();
    const cleanName = input.name.trim();
    const cleanUnit = normalizeUnit(input.unit);

    return pantryRepository.create({
      userId: input.userId,
      name: cleanName,
      normalizedName: normalizeName(cleanName),
      quantity: Number(input.quantity.toFixed(2)),
      unit: cleanUnit,
      category: input.category?.trim() || "General",
      expiryDate: input.expiryDate ? input.expiryDate.slice(0, 10) : null,
      createdAt: now,
      updatedAt: now,
    });
  },

  /** Deletes a user-scoped pantry item by ID. */
  async deletePantryItem(userId: string, id: string): Promise<boolean> {
    return pantryRepository.deleteById(userId, id);
  },
};
