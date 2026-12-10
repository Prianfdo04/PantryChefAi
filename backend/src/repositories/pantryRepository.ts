import { ObjectId } from "mongodb";
import { getDb } from "../config/db";
import type { PantryItem } from "../../../shared/types";

interface PantryDocument {
  _id: ObjectId;
  userId: string;
  name: string;
  normalizedName: string;
  quantity: number;
  unit: string;
  category?: string;
  expiryDate?: string | null;
  createdAt: string;
  updatedAt: string;
}

function toPantryItem(doc: PantryDocument): PantryItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    name: doc.name,
    normalizedName: doc.normalizedName,
    quantity: doc.quantity,
    unit: doc.unit,
    category: doc.category,
    expiryDate: doc.expiryDate ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const pantryRepository = {
  /** Lists all pantry items scoped to a userId, using the expiryDate compound index. */
  async findByUserId(userId: string): Promise<PantryItem[]> {
    const col = getDb().collection<PantryDocument>("pantry_items");
    const docs = await col
      .find({ userId })
      .sort({ expiryDate: 1, createdAt: -1 })
      .toArray();
    return docs.map(toPantryItem);
  },

  /** Inserts a new pantry item scoped to a userId. */
  async create(item: Omit<PantryItem, "id">): Promise<PantryItem> {
    const col = getDb().collection<Omit<PantryDocument, "_id">>("pantry_items");
    const result = await col.insertOne(item);
    return {
      id: result.insertedId.toString(),
      ...item,
    };
  },

  /** Deletes a pantry item only if it belongs to the given userId. */
  async deleteById(userId: string, id: string): Promise<boolean> {
    if (!ObjectId.isValid(id)) return false;
    const col = getDb().collection<PantryDocument>("pantry_items");
    const res = await col.deleteOne({ _id: new ObjectId(id), userId });
    return res.deletedCount === 1;
  },
};
