import { ObjectId } from "mongodb";
import { getDb } from "../config/db";
import type { ShoppingListItem } from "../../../shared/types";

interface ShoppingListDocument {
  _id: ObjectId;
  userId: string;
  name: string;
  normalizedName: string;
  quantity: number;
  unit: string;
  sourceRecipes: string[];
  checked: boolean;
  updatedAt: string;
}

function toShoppingListItem(doc: ShoppingListDocument): ShoppingListItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    name: doc.name,
    normalizedName: doc.normalizedName,
    quantity: doc.quantity,
    unit: doc.unit,
    sourceRecipes: doc.sourceRecipes,
    checked: doc.checked,
    updatedAt: doc.updatedAt,
  };
}

export interface UpsertShoppingItemInput {
  name: string;
  normalizedName: string;
  quantity: number;
  unit: string;
  sourceRecipe?: string;
}

export const shoppingListRepository = {
  /** Lists all shopping list items for a userId. */
  async findByUserId(userId: string): Promise<ShoppingListItem[]> {
    const col = getDb().collection<ShoppingListDocument>("shopping_lists");
    const docs = await col
      .find({ userId })
      .sort({ checked: 1, updatedAt: -1 })
      .toArray();
    return docs.map(toShoppingListItem);
  },

  /**
   * Deduplicates and upserts items per (userId, normalizedName), summing quantities
   * when units match and tracking source recipes.
   */
  async upsertDeduplicated(
    userId: string,
    items: UpsertShoppingItemInput[]
  ): Promise<ShoppingListItem[]> {
    const col = getDb().collection<ShoppingListDocument>("shopping_lists");
    const now = new Date().toISOString();
    const updated: ShoppingListItem[] = [];

    for (const item of items) {
      const existing = await col.findOne({
        userId,
        normalizedName: item.normalizedName,
      });

      if (existing) {
        const nextQty =
          existing.unit === item.unit
            ? Number((existing.quantity + item.quantity).toFixed(2))
            : Math.max(existing.quantity, item.quantity);

        const nextSources = item.sourceRecipe
          ? Array.from(new Set([...existing.sourceRecipes, item.sourceRecipe]))
          : existing.sourceRecipes;

        await col.updateOne(
          { _id: existing._id, userId },
          {
            $set: {
              quantity: nextQty,
              sourceRecipes: nextSources,
              checked: false,
              updatedAt: now,
            },
          }
        );

        updated.push({
          ...toShoppingListItem(existing),
          quantity: nextQty,
          sourceRecipes: nextSources,
          checked: false,
          updatedAt: now,
        });
      } else {
        const doc: Omit<ShoppingListDocument, "_id"> = {
          userId,
          name: item.name,
          normalizedName: item.normalizedName,
          quantity: item.quantity,
          unit: item.unit,
          sourceRecipes: item.sourceRecipe ? [item.sourceRecipe] : [],
          checked: false,
          updatedAt: now,
        };
        const res = await col.insertOne(doc as ShoppingListDocument);
        updated.push({
          id: res.insertedId.toString(),
          ...doc,
        });
      }
    }

    return updated;
  },

  /** Updates checked status for a user-owned shopping list item. */
  async setChecked(
    userId: string,
    id: string,
    checked: boolean
  ): Promise<boolean> {
    if (!ObjectId.isValid(id)) return false;
    const col = getDb().collection<ShoppingListDocument>("shopping_lists");
    const res = await col.updateOne(
      { _id: new ObjectId(id), userId },
      { $set: { checked, updatedAt: new Date().toISOString() } }
    );
    return res.matchedCount === 1;
  },

  /** Deletes a shopping list item scoped to userId. */
  async deleteById(userId: string, id: string): Promise<boolean> {
    if (!ObjectId.isValid(id)) return false;
    const col = getDb().collection<ShoppingListDocument>("shopping_lists");
    const res = await col.deleteOne({ _id: new ObjectId(id), userId });
    return res.deletedCount === 1;
  },
};
