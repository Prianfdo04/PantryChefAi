import { ObjectId } from "mongodb";
import { getDb } from "../config/db";
import type { Recipe, RecipeIngredient } from "../../../shared/types";

export interface RecipeSeedInput {
  slug: string;
  title: string;
  description: string;
  dietTags: string[];
  prepMinutes: number;
  servings: number;
  ingredients: RecipeIngredient[];
  instructions: string[];
  embedding: number[];
}

interface RecipeDocument extends Omit<Recipe, "id"> {
  _id: ObjectId;
  slug?: string;
  embedding?: number[];
}

function toCompactRecipe(doc: RecipeDocument): Recipe {
  return {
    id: doc._id.toString(),
    title: doc.title,
    description: doc.description,
    dietTags: doc.dietTags,
    prepMinutes: doc.prepMinutes,
    servings: doc.servings,
    ingredients: doc.ingredients,
    instructions: doc.instructions,
    score: doc.score,
  };
}

export interface VectorSearchOptions {
  limit?: number;
  dietTags?: string[];
  maxPrepMinutes?: number;
  minScore?: number;
}

export const recipeRepository = {
  /**
   * Executes Atlas $vectorSearch as stage 1 on recipes.embedding with optional
   * pre-filters, excluding raw embedding vectors and filtering low-score hits.
   */
  async vectorSearch(
    queryVector: number[],
    options: VectorSearchOptions = {}
  ): Promise<Recipe[]> {
    const limit = Math.min(options.limit ?? 5, 8);
    const minScore = options.minScore ?? 0.55;

    const filterClauses: Record<string, unknown>[] = [];
    if (options.dietTags && options.dietTags.length > 0) {
      filterClauses.push({ dietTags: { $in: options.dietTags } });
    }
    if (typeof options.maxPrepMinutes === "number") {
      filterClauses.push({ prepMinutes: { $lte: options.maxPrepMinutes } });
    }

    const vectorSearchStage: Record<string, unknown> = {
      index: "vector_index",
      path: "embedding",
      queryVector,
      numCandidates: Math.max(limit * 10, 40),
      limit,
    };

    if (filterClauses.length === 1) {
      vectorSearchStage.filter = filterClauses[0];
    } else if (filterClauses.length > 1) {
      vectorSearchStage.filter = { $and: filterClauses };
    }

    const pipeline: Record<string, unknown>[] = [
      { $vectorSearch: vectorSearchStage },
      {
        $project: {
          embedding: 0,
          score: { $meta: "vectorSearchScore" },
        },
      },
      {
        $match: {
          score: { $gte: minScore },
        },
      },
    ];

    const col = getDb().collection<RecipeDocument>("recipes");
    const docs = await col.aggregate<RecipeDocument>(pipeline).toArray();
    return docs.map(toCompactRecipe);
  },

  /** Fetches compact recipes by their string ObjectIds (without embedding vectors). */
  async findByIds(ids: string[]): Promise<Recipe[]> {
    const objectIds = ids
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    if (objectIds.length === 0) return [];

    const col = getDb().collection<RecipeDocument>("recipes");
    const docs = await col
      .find({ _id: { $in: objectIds } }, { projection: { embedding: 0 } })
      .toArray();
    return docs.map(toCompactRecipe);
  },

  /** Upserts seeded recipes by unique slug for idempotent seeding. */
  async upsertBySlug(recipes: RecipeSeedInput[]): Promise<number> {
    const col = getDb().collection("recipes");
    let upsertedOrModified = 0;
    for (const recipe of recipes) {
      const res = await col.updateOne(
        { slug: recipe.slug },
        { $set: recipe },
        { upsert: true }
      );
      if (res.upsertedCount > 0 || res.modifiedCount > 0) {
        upsertedOrModified += 1;
      }
    }
    return upsertedOrModified;
  },
};
