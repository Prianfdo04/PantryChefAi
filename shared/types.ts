export interface PantryItem {
  id: string;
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

export interface RecipeIngredient {
  name: string;
  normalizedName: string;
  quantity: number;
  unit: string;
  optional?: boolean;
}

export interface Recipe {
  id: string;
  title: string;
  description: string;
  dietTags: string[];
  prepMinutes: number;
  servings: number;
  ingredients: RecipeIngredient[];
  instructions: string[];
  score?: number;
}

export interface ShoppingListItem {
  id: string;
  userId: string;
  name: string;
  normalizedName: string;
  quantity: number;
  unit: string;
  sourceRecipes: string[];
  checked: boolean;
  updatedAt: string;
}

export interface MissingIngredient {
  name: string;
  normalizedName: string;
  neededQuantity: number;
  availableQuantity: number;
  missingQuantity: number;
  unit: string;
}

export interface PlannedMeal {
  recipeId: string;
  title: string;
  prepMinutes: number;
  dietTags: string[];
  reason: string;
  usedPantryItems: string[];
  missingIngredients: MissingIngredient[];
  instructions: string[];
}

export interface MealPlanResponse {
  summary: string;
  meals: PlannedMeal[];
  addedShoppingItems: Array<{
    name: string;
    quantity: number;
    unit: string;
  }>;
  explanations: string[];
  stepsUsed: number;
}

export type AgentStepEventType =
  | "step"
  | "tool_call"
  | "tool_result"
  | "final_plan"
  | "error";

export interface AgentStepEvent {
  type: AgentStepEventType;
  step?: number;
  maxSteps?: number;
  toolName?: string;
  message: string;
  argsSummary?: Record<string, unknown>;
  resultSummary?: unknown;
  plan?: MealPlanResponse;
  timestamp: string;
}
