import { closeDb, connectDb } from "../config/db";
import { embedText } from "../config/gemini";
import {
  recipeRepository,
  type RecipeSeedInput,
} from "../repositories/recipeRepository";
import { normalizeName, normalizeUnit } from "../utils/normalize";

interface RawRecipe {
  slug: string;
  title: string;
  description: string;
  dietTags: string[];
  prepMinutes: number;
  servings: number;
  ingredients: Array<{
    name: string;
    quantity: number;
    unit: string;
    optional?: boolean;
  }>;
  instructions: string[];
}

const SAMPLE_RECIPES: RawRecipe[] = [
  {
    slug: "garlic-lemon-spinach-pasta",
    title: "Garlic Lemon Spinach Pasta",
    description:
      "Quick 20-minute weeknight pasta tossed with wilted spinach, garlic, olive oil, and parmesan.",
    dietTags: ["vegetarian", "quick"],
    prepMinutes: 20,
    servings: 2,
    ingredients: [
      { name: "Spaghetti", quantity: 200, unit: "g" },
      { name: "Fresh Spinach", quantity: 150, unit: "g" },
      { name: "Garlic", quantity: 3, unit: "cloves" },
      { name: "Olive Oil", quantity: 2, unit: "tbsp" },
      { name: "Lemon", quantity: 1, unit: "pcs" },
      { name: "Parmesan Cheese", quantity: 40, unit: "g", optional: true },
    ],
    instructions: [
      "Boil spaghetti in salted water until al dente, reserving 1/2 cup pasta water.",
      "Saute minced garlic in olive oil for 1 minute, then wilt spinach.",
      "Toss pasta with spinach, lemon juice, pasta water, and parmesan.",
    ],
  },
  {
    slug: "mediterranean-chickpea-bowl",
    title: "Mediterranean Chickpea & Tomato Bowl",
    description:
      "Bright no-cook or lightly warmed grain bowl with chickpeas, cucumber, cherry tomatoes, and feta.",
    dietTags: ["vegetarian", "gluten-free", "mediterranean"],
    prepMinutes: 15,
    servings: 2,
    ingredients: [
      { name: "Chickpeas", quantity: 400, unit: "g" },
      { name: "Cherry Tomatoes", quantity: 200, unit: "g" },
      { name: "Cucumber", quantity: 1, unit: "pcs" },
      { name: "Olive Oil", quantity: 2, unit: "tbsp" },
      { name: "Lemon", quantity: 1, unit: "pcs" },
      { name: "Feta Cheese", quantity: 80, unit: "g" },
    ],
    instructions: [
      "Rinse and drain chickpeas, then halve cherry tomatoes and dice cucumber.",
      "Whisk olive oil, lemon juice, oregano, salt, and pepper.",
      "Toss vegetables and chickpeas with dressing and crumble feta on top.",
    ],
  },
  {
    slug: "ginger-soy-tofu-stir-fry",
    title: "Crispy Ginger Soy Tofu Stir-Fry",
    description:
      "High-protein vegan stir-fry with crispy tofu, broccoli, bell pepper, and savory ginger-garlic soy glaze.",
    dietTags: ["vegan", "vegetarian", "high-protein", "dairy-free"],
    prepMinutes: 25,
    servings: 2,
    ingredients: [
      { name: "Firm Tofu", quantity: 300, unit: "g" },
      { name: "Broccoli", quantity: 250, unit: "g" },
      { name: "Bell Pepper", quantity: 1, unit: "pcs" },
      { name: "Soy Sauce", quantity: 3, unit: "tbsp" },
      { name: "Garlic", quantity: 2, unit: "cloves" },
      { name: "Rice", quantity: 180, unit: "g" },
    ],
    instructions: [
      "Cook rice according to package instructions.",
      "Pan-sear cubed tofu until golden, then set aside.",
      "Stir-fry broccoli and bell pepper with garlic, return tofu, and coat in soy sauce.",
    ],
  },
  {
    slug: "herb-chicken-quinoa-skillet",
    title: "One-Pan Herb Chicken & Quinoa Skillet",
    description:
      "Balanced high-protein skillet meal combining diced chicken breast, quinoa, zucchini, and tomatoes.",
    dietTags: ["high-protein", "gluten-free", "dairy-free"],
    prepMinutes: 30,
    servings: 3,
    ingredients: [
      { name: "Chicken Breast", quantity: 400, unit: "g" },
      { name: "Quinoa", quantity: 180, unit: "g" },
      { name: "Zucchini", quantity: 1, unit: "pcs" },
      { name: "Cherry Tomatoes", quantity: 150, unit: "g" },
      { name: "Garlic", quantity: 3, unit: "cloves" },
      { name: "Olive Oil", quantity: 1, unit: "tbsp" },
    ],
    instructions: [
      "Brown seasoned chicken cubes in olive oil for 5 minutes.",
      "Add garlic, rinsed quinoa, and 360 ml water; simmer covered for 15 minutes.",
      "Fold in diced zucchini and cherry tomatoes for the final 5 minutes.",
    ],
  },
  {
    slug: "tomato-basil-shakshuka",
    title: "Spiced Tomato & Spinach Shakshuka",
    description:
      "Warming skillet of eggs poached in garlicky crushed tomatoes with wilted greens.",
    dietTags: ["vegetarian", "gluten-free", "high-protein"],
    prepMinutes: 20,
    servings: 2,
    ingredients: [
      { name: "Eggs", quantity: 4, unit: "pcs" },
      { name: "Crushed Tomatoes", quantity: 400, unit: "g" },
      { name: "Fresh Spinach", quantity: 100, unit: "g" },
      { name: "Onion", quantity: 1, unit: "pcs" },
      { name: "Garlic", quantity: 2, unit: "cloves" },
      { name: "Olive Oil", quantity: 1, unit: "tbsp" },
    ],
    instructions: [
      "Saute diced onion and garlic in olive oil until softened.",
      "Pour in crushed tomatoes, season with cumin and paprika, and simmer 8 minutes.",
      "Stir in spinach, make 4 wells, crack in eggs, and cover until whites set.",
    ],
  },
  {
    slug: "black-bean-avocado-tacos",
    title: "Smoky Black Bean & Avocado Tacos",
    description:
      "Fast 15-minute plant-based tacos with spiced black beans, ripe avocado, lime, and red cabbage.",
    dietTags: ["vegan", "vegetarian", "quick", "dairy-free"],
    prepMinutes: 15,
    servings: 2,
    ingredients: [
      { name: "Black Beans", quantity: 400, unit: "g" },
      { name: "Corn Tortillas", quantity: 6, unit: "pcs" },
      { name: "Avocado", quantity: 1, unit: "pcs" },
      { name: "Lime", quantity: 1, unit: "pcs" },
      { name: "Onion", quantity: 1, unit: "pcs" },
    ],
    instructions: [
      "Simmer drained black beans with cumin and diced onion for 6 minutes.",
      "Warm corn tortillas on a dry skillet.",
      "Fill tortillas with beans, sliced avocado, and fresh lime juice.",
    ],
  },
  {
    slug: "creamy-mushroom-risotto",
    title: "Garlic Mushroom & Thyme Risotto",
    description:
      "Comforting vegetarian risotto loaded with seared mushrooms, garlic, and parmesan.",
    dietTags: ["vegetarian", "gluten-free"],
    prepMinutes: 35,
    servings: 3,
    ingredients: [
      { name: "Arborio Rice", quantity: 250, unit: "g" },
      { name: "Mushrooms", quantity: 250, unit: "g" },
      { name: "Onion", quantity: 1, unit: "pcs" },
      { name: "Garlic", quantity: 2, unit: "cloves" },
      { name: "Vegetable Broth", quantity: 800, unit: "ml" },
      { name: "Parmesan Cheese", quantity: 50, unit: "g" },
    ],
    instructions: [
      "Sear sliced mushrooms until browned and set aside.",
      "Toast onion, garlic, and arborio rice, then ladle warm broth gradually while stirring.",
      "Fold in seared mushrooms and parmesan before serving.",
    ],
  },
  {
    slug: "salmon-roasted-broccoli-sheetpan",
    title: "Lemon Garlic Salmon & Roasted Broccoli",
    description:
      "Low-cleanup sheet-pan dinner rich in omega-3s with tender roasted broccoli florets.",
    dietTags: ["high-protein", "gluten-free", "dairy-free", "low-carb"],
    prepMinutes: 25,
    servings: 2,
    ingredients: [
      { name: "Salmon Fillet", quantity: 320, unit: "g" },
      { name: "Broccoli", quantity: 300, unit: "g" },
      { name: "Lemon", quantity: 1, unit: "pcs" },
      { name: "Garlic", quantity: 2, unit: "cloves" },
      { name: "Olive Oil", quantity: 2, unit: "tbsp" },
    ],
    instructions: [
      "Preheat oven to 200C and toss broccoli with half the olive oil and garlic.",
      "Place salmon fillets on the same tray, brush with olive oil and lemon slices.",
      "Roast 14-16 minutes until salmon flakes easily.",
    ],
  },
  {
    slug: "red-lentil-coconut-curry",
    title: "Warming Red Lentil & Spinach Coconut Curry",
    description:
      "Budget-friendly vegan curry simmered with red lentils, crushed tomatoes, coconut milk, and spinach.",
    dietTags: ["vegan", "vegetarian", "gluten-free", "dairy-free"],
    prepMinutes: 30,
    servings: 4,
    ingredients: [
      { name: "Red Lentils", quantity: 250, unit: "g" },
      { name: "Coconut Milk", quantity: 400, unit: "ml" },
      { name: "Crushed Tomatoes", quantity: 400, unit: "g" },
      { name: "Fresh Spinach", quantity: 120, unit: "g" },
      { name: "Onion", quantity: 1, unit: "pcs" },
      { name: "Garlic", quantity: 3, unit: "cloves" },
    ],
    instructions: [
      "Saute onion and garlic with curry powder until fragrant.",
      "Add rinsed red lentils, crushed tomatoes, and coconut milk; simmer 18 minutes.",
      "Stir in fresh spinach until wilted and serve warm.",
    ],
  },
  {
    slug: "berry-banana-oat-parfait",
    title: "Greek Yogurt, Oat & Berry Breakfast Bowl",
    description:
      "No-cook 5-minute high-protein breakfast bowl using ripe bananas, oats, yogurt, and berries.",
    dietTags: ["vegetarian", "quick", "high-protein"],
    prepMinutes: 5,
    servings: 1,
    ingredients: [
      { name: "Greek Yogurt", quantity: 200, unit: "g" },
      { name: "Rolled Oats", quantity: 50, unit: "g" },
      { name: "Banana", quantity: 1, unit: "pcs" },
      { name: "Mixed Berries", quantity: 100, unit: "g" },
      { name: "Honey", quantity: 1, unit: "tbsp", optional: true },
    ],
    instructions: [
      "Spoon Greek yogurt into a bowl and stir in rolled oats.",
      "Top with sliced banana, mixed berries, and a drizzle of honey.",
    ],
  },
];

async function runSeed(): Promise<void> {
  await connectDb();
  console.log(`Embedding and seeding ${SAMPLE_RECIPES.length} recipes...`);

  const prepared: RecipeSeedInput[] = [];
  for (const recipe of SAMPLE_RECIPES) {
    const ingredientNames = recipe.ingredients.map((i) => i.name).join(", ");
    const embeddingText = [
      recipe.title,
      recipe.description,
      `Diet: ${recipe.dietTags.join(", ")}`,
      `Prep time: ${recipe.prepMinutes} minutes`,
      `Ingredients: ${ingredientNames}`,
    ].join(" | ");

    const embedding = await embedText(embeddingText);
    prepared.push({
      ...recipe,
      ingredients: recipe.ingredients.map((ing) => ({
        name: ing.name,
        normalizedName: normalizeName(ing.name),
        quantity: ing.quantity,
        unit: normalizeUnit(ing.unit),
        optional: ing.optional,
      })),
      embedding,
    });
    console.log(`Embedded: ${recipe.title} (${embedding.length} dims)`);
  }

  const count = await recipeRepository.upsertBySlug(prepared);
  console.log(`Seeding complete. Upserted/updated ${count} recipes.`);
  await closeDb();
}

runSeed().catch(async (err) => {
  console.error("Recipe seeding failed:", err);
  await closeDb();
  process.exit(1);
});
