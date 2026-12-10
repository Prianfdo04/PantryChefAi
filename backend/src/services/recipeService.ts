import { embedText } from "../config/gemini";
import { recipeRepository } from "../repositories/recipeRepository";
import { pantryService } from "./pantryService";
import { normalizeName, normalizeUnit } from "../utils/normalize";
import type { MissingIngredient, Recipe } from "../../../shared/types";

export interface CompactRecipeHit {
  id: string;
  title: string;
  description: string;
  dietTags: string[];
  prepMinutes: number;
  servings: number;
  ingredients: Array<{ name: string; quantity: number; unit: string }>;
  instructions: string[];
  score: number;
}

export interface RecipeMissingReport {
  recipeId: string;
  title: string;
  usedPantryItems: string[];
  missingIngredients: MissingIngredient[];
}

function toBaseMetric(quantity: number, unit: string): { qty: number; unit: string } {
  const u = normalizeUnit(unit);
  if (u === "kg") return { qty: quantity * 1000, unit: "g" };
  if (u === "l") return { qty: quantity * 1000, unit: "ml" };
  return { qty: quantity, unit: u };
}

export const recipeService = {
  /** Embeds the search query and retrieves compact top-k recipes via $vectorSearch. */
  async searchRecipes(params: {
    query: string;
    dietTags?: string[];
    maxPrepMinutes?: number;
    limit?: number;
  }): Promise<CompactRecipeHit[]> {
    const queryVector = await embedText(params.query);
    let hits: Recipe[];
    try {
      hits = await recipeRepository.vectorSearch(queryVector, {
        limit: Math.min(params.limit ?? 5, 5),
        dietTags: params.dietTags,
        maxPrepMinutes: params.maxPrepMinutes,
        minScore: 0.55,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("vector_index") || msg.includes("$vectorSearch")) {
        throw new Error(
          "Atlas Vector Search index 'vector_index' on 'recipes.embedding' is not configured. See REQUIREMENTS.md to create it."
        );
      }
      throw err;
    }

    return hits.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      dietTags: r.dietTags,
      prepMinutes: r.prepMinutes,
      servings: r.servings,
      ingredients: r.ingredients.map((ing) => ({
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit,
      })),
      instructions: r.instructions,
      score: Number((r.score ?? 0).toFixed(4)),
    }));
  },

  /** Computes missing ingredients for given recipeIds against a user's pantry. */
  async computeMissingIngredients(
    userId: string,
    recipeIds: string[]
  ): Promise<RecipeMissingReport[]> {
    const [recipes, pantry] = await Promise.all([
      recipeRepository.findByIds(recipeIds),
      pantryService.listPantry(userId),
    ]);

    const pantryMap = new Map<string, { qty: number; unit: string }>();
    for (const item of pantry) {
      const key = normalizeName(item.name);
      const base = toBaseMetric(item.quantity, item.unit);
      const existing = pantryMap.get(key);
      if (!existing) {
        pantryMap.set(key, base);
      } else if (existing.unit === base.unit) {
        existing.qty += base.qty;
      }
    }

    return recipes.map((recipe) => {
      const usedPantryItems: string[] = [];
      const missingIngredients: MissingIngredient[] = [];

      for (const ing of recipe.ingredients) {
        const key = normalizeName(ing.normalizedName || ing.name);
        const neededBase = toBaseMetric(ing.quantity, ing.unit);
        const stock = pantryMap.get(key);

        if (!stock) {
          if (!ing.optional) {
            missingIngredients.push({
              name: ing.name,
              normalizedName: key,
              neededQuantity: ing.quantity,
              availableQuantity: 0,
              missingQuantity: ing.quantity,
              unit: normalizeUnit(ing.unit),
            });
          }
          continue;
        }

        if (stock.unit === neededBase.unit) {
          usedPantryItems.push(ing.name);
          if (stock.qty < neededBase.qty) {
            const diffBase = neededBase.qty - stock.qty;
            const scale = normalizeUnit(ing.unit) === "kg" || normalizeUnit(ing.unit) === "l" ? 1000 : 1;
            missingIngredients.push({
              name: ing.name,
              normalizedName: key,
              neededQuantity: ing.quantity,
              availableQuantity: Number((stock.qty / scale).toFixed(2)),
              missingQuantity: Number((diffBase / scale).toFixed(2)),
              unit: normalizeUnit(ing.unit),
            });
          }
        } else {
          // Different unit family (e.g. pcs vs g): treat as available in pantry
          usedPantryItems.push(ing.name);
        }
      }

      return {
        recipeId: recipe.id,
        title: recipe.title,
        usedPantryItems,
        missingIngredients,
      };
    });
  },
};
