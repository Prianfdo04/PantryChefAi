import {
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type Schema,
} from "@google/genai";
import { GEMINI_AGENT_MODEL, getGeminiClient } from "../config/gemini";
import { agentRunRepository } from "../repositories/agentRunRepository";
import { pantryService } from "./pantryService";
import { recipeService } from "./recipeService";
import { shoppingListService } from "./shoppingListService";
import type { AgentStepEvent, MealPlanResponse } from "../../../shared/types";

export const MAX_AGENT_STEPS = 4;

export interface PlanMealInput {
  userId: string;
  prompt: string;
  dietTags?: string[];
  maxPrepMinutes?: number;
  autoAddShoppingList?: boolean;
}

const toolDeclarations: FunctionDeclaration[] = [
  {
    name: "get_pantry_items",
    description:
      "Retrieve the user's current pantry ingredients sorted by soonest expiry date.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeExpired: {
          type: Type.BOOLEAN,
          description: "Whether to include expired items (default false).",
        },
      },
    },
  },
  {
    name: "search_recipes_vector",
    description:
      "Semantic vector search over recipes using Atlas $vectorSearch with optional dietTags and maxPrepMinutes pre-filters.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Semantic query describing desired ingredients, cuisine, or meal style.",
        },
        dietTags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Optional dietary tags like vegan, vegetarian, high-protein, gluten-free.",
        },
        maxPrepMinutes: {
          type: Type.NUMBER,
          description: "Optional maximum preparation time in minutes.",
        },
        limit: {
          type: Type.NUMBER,
          description: "Maximum recipes to retrieve (1-5).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "compute_missing_ingredients",
    description:
      "Compare candidate recipe IDs against the user's pantry inventory to compute used and missing ingredients.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        recipeIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "List of recipe IDs returned from search_recipes_vector.",
        },
      },
      required: ["recipeIds"],
    },
  },
  {
    name: "add_shopping_list_items",
    description:
      "Add missing ingredients to the user's deduplicated shopping list in MongoDB.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              quantity: { type: Type.NUMBER },
              unit: { type: Type.STRING },
              sourceRecipe: { type: Type.STRING },
            },
            required: ["name", "quantity", "unit"],
          },
        },
      },
      required: ["items"],
    },
  },
];

const mealPlanResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    meals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          recipeId: { type: Type.STRING },
          title: { type: Type.STRING },
          prepMinutes: { type: Type.NUMBER },
          dietTags: { type: Type.ARRAY, items: { type: Type.STRING } },
          reason: { type: Type.STRING },
          usedPantryItems: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingIngredients: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                normalizedName: { type: Type.STRING },
                neededQuantity: { type: Type.NUMBER },
                availableQuantity: { type: Type.NUMBER },
                missingQuantity: { type: Type.NUMBER },
                unit: { type: Type.STRING },
              },
              required: [
                "name",
                "normalizedName",
                "neededQuantity",
                "availableQuantity",
                "missingQuantity",
                "unit",
              ],
            },
          },
          instructions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          "recipeId",
          "title",
          "prepMinutes",
          "dietTags",
          "reason",
          "usedPantryItems",
          "missingIngredients",
          "instructions",
        ],
      },
    },
    addedShoppingItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit: { type: Type.STRING },
        },
        required: ["name", "quantity", "unit"],
      },
    },
    explanations: { type: Type.ARRAY, items: { type: Type.STRING } },
    stepsUsed: { type: Type.NUMBER },
  },
  required: ["summary", "meals", "addedShoppingItems", "explanations", "stepsUsed"],
};

function nowIso(): string {
  return new Date().toISOString();
}

export const mealPlannerAgentService = {
  /**
   * Executes the bounded Gemini 3.5 Flash-Lite tool-calling loop (max 4 steps),
   * emits live SSE step events, produces a JSON-schema meal plan, and logs to agent_runs.
   */
  async runMealPlanner(
    input: PlanMealInput,
    emit: (event: AgentStepEvent) => void,
    abortSignal?: AbortSignal
  ): Promise<MealPlanResponse> {
    const startTime = Date.now();
    const toolsCalled: string[] = [];
    let stepsUsed = 0;
    let status: "completed" | "failed" | "aborted" = "completed";
    let errorMessage: string | undefined;

    const ai = getGeminiClient();

    const constraintLines: string[] = [
      `User request: ${input.prompt}`,
      input.dietTags?.length ? `Diet filters: ${input.dietTags.join(", ")}` : "",
      input.maxPrepMinutes ? `Max prep time: ${input.maxPrepMinutes} minutes` : "",
      `Auto-add missing items to shopping list: ${input.autoAddShoppingList !== false}`,
    ].filter(Boolean);

    const systemInstruction = [
      "You are PantryChefAi, a concise meal-planning assistant.",
      "Workflow: (1) Call get_pantry_items to inspect expiring ingredients, (2) Call search_recipes_vector with pantry ingredients + user preferences, (3) Call compute_missing_ingredients on the best 2-3 recipes, (4) If auto-add is true and items are missing, call add_shopping_list_items.",
      "Stay within the 4-step tool budget and keep queries focused.",
    ].join(" ");

    const contents: Content[] = [
      {
        role: "user",
        parts: [{ text: constraintLines.join("\n") }],
      },
    ];

    try {
      for (let step = 1; step <= MAX_AGENT_STEPS; step++) {
        if (abortSignal?.aborted) {
          status = "aborted";
          throw new Error("Meal planning aborted by client.");
        }

        stepsUsed = step;
        emit({
          type: "step",
          step,
          maxSteps: MAX_AGENT_STEPS,
          message: `Agent reasoning step ${step} of ${MAX_AGENT_STEPS}...`,
          timestamp: nowIso(),
        });

        const response = await ai.models.generateContent({
          model: GEMINI_AGENT_MODEL,
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: toolDeclarations }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          },
        });

        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        }

        const calls = response.functionCalls;
        if (!calls || calls.length === 0) {
          break;
        }

        const functionResponseParts: Content["parts"] = [];

        for (const call of calls) {
          if (abortSignal?.aborted) {
            status = "aborted";
            throw new Error("Meal planning aborted by client.");
          }

          const toolName = call.name ?? "unknown_tool";
          const args = (call.args ?? {}) as Record<string, unknown>;
          toolsCalled.push(toolName);

          emit({
            type: "tool_call",
            step,
            maxSteps: MAX_AGENT_STEPS,
            toolName,
            argsSummary: args,
            message: `Calling ${toolName}`,
            timestamp: nowIso(),
          });

          const toolOutput = await executeTool(toolName, args, input);

          emit({
            type: "tool_result",
            step,
            maxSteps: MAX_AGENT_STEPS,
            toolName,
            resultSummary: summarizeToolOutput(toolName, toolOutput),
            message: `Completed ${toolName}`,
            timestamp: nowIso(),
          });

          functionResponseParts.push({
            functionResponse: {
              name: toolName,
              response: { result: toolOutput },
            },
          });
        }

        contents.push({
          role: "user",
          parts: functionResponseParts,
        });
      }

      if (abortSignal?.aborted) {
        status = "aborted";
        throw new Error("Meal planning aborted by client.");
      }

      emit({
        type: "step",
        step: stepsUsed,
        maxSteps: MAX_AGENT_STEPS,
        message: "Synthesizing structured meal plan...",
        timestamp: nowIso(),
      });

      contents.push({
        role: "user",
        parts: [
          {
            text: `Return the final meal plan JSON using only the recipes and missing ingredients observed in the tool results. Set stepsUsed to ${stepsUsed}.`,
          },
        ],
      });

      const structuredRes = await ai.models.generateContent({
        model: GEMINI_AGENT_MODEL,
        contents,
        config: {
          systemInstruction:
            "Output valid JSON strictly matching the schema. Keep explanations concise and factual based on tool results.",
          responseMimeType: "application/json",
          responseSchema: mealPlanResponseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const rawJson = structuredRes.text;
      if (!rawJson) {
        throw new Error("Gemini returned an empty structured meal plan.");
      }

      const plan = JSON.parse(rawJson) as MealPlanResponse;
      plan.stepsUsed = stepsUsed;

      emit({
        type: "final_plan",
        step: stepsUsed,
        maxSteps: MAX_AGENT_STEPS,
        message: "Meal plan generated successfully.",
        plan,
        timestamp: nowIso(),
      });

      return plan;
    } catch (err) {
      if (status !== "aborted") {
        status = "failed";
      }
      errorMessage = err instanceof Error ? err.message : "Unknown agent error";
      console.error(
        `[MealPlannerAgent] Failed at step ${stepsUsed} (status=${status}, tools=${toolsCalled.join(",")}):`,
        err
      );
      emit({
        type: "error",
        step: stepsUsed,
        maxSteps: MAX_AGENT_STEPS,
        message: errorMessage,
        timestamp: nowIso(),
      });
      throw err;
    } finally {
      try {
        await agentRunRepository.insertRun({
          userId: input.userId,
          prompt: input.prompt,
          status,
          stepsUsed,
          toolsCalled,
          durationMs: Date.now() - startTime,
          error: errorMessage,
          createdAt: nowIso(),
        });
      } catch (logErr) {
        console.error("Failed to log agent_run:", logErr);
      }
    }
  },
};

async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  input: PlanMealInput
): Promise<unknown> {
  switch (toolName) {
    case "get_pantry_items": {
      const includeExpired = Boolean(args.includeExpired ?? false);
      return pantryService.listCompactPantry(input.userId, includeExpired);
    }
    case "search_recipes_vector": {
      const query = String(args.query ?? input.prompt);
      const dietTags = Array.isArray(args.dietTags)
        ? args.dietTags.map(String)
        : input.dietTags;
      const maxPrepMinutes =
        typeof args.maxPrepMinutes === "number"
          ? args.maxPrepMinutes
          : input.maxPrepMinutes;
      const limit = typeof args.limit === "number" ? args.limit : 4;
      return recipeService.searchRecipes({
        query,
        dietTags,
        maxPrepMinutes,
        limit,
      });
    }
    case "compute_missing_ingredients": {
      const recipeIds = Array.isArray(args.recipeIds)
        ? args.recipeIds.map(String)
        : [];
      return recipeService.computeMissingIngredients(input.userId, recipeIds);
    }
    case "add_shopping_list_items": {
      const rawItems = Array.isArray(args.items) ? args.items : [];
      const items = rawItems.map((entry) => {
        const obj = entry as Record<string, unknown>;
        return {
          name: String(obj.name ?? ""),
          quantity: Number(obj.quantity ?? 1),
          unit: String(obj.unit ?? "pcs"),
          sourceRecipe: obj.sourceRecipe ? String(obj.sourceRecipe) : undefined,
        };
      });
      const saved = await shoppingListService.addDeduplicatedItems(
        input.userId,
        items
      );
      return saved.map((s) => ({
        name: s.name,
        quantity: s.quantity,
        unit: s.unit,
      }));
    }
    default:
      throw new Error(`Unsupported tool requested: ${toolName}`);
  }
}

function summarizeToolOutput(toolName: string, output: unknown): unknown {
  if (!Array.isArray(output)) return output;
  switch (toolName) {
    case "get_pantry_items":
      return { count: output.length, items: output.slice(0, 6) };
    case "search_recipes_vector":
      return {
        count: output.length,
        titles: output.map((r) => (r as { title?: string }).title),
      };
    case "compute_missing_ingredients":
      return output.map((r) => {
        const rep = r as {
          title?: string;
          missingIngredients?: unknown[];
        };
        return {
          title: rep.title,
          missingCount: rep.missingIngredients?.length ?? 0,
        };
      });
    case "add_shopping_list_items":
      return { addedCount: output.length, items: output };
    default:
      return { count: output.length };
  }
}
