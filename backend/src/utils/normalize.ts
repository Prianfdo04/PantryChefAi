/** Normalizes ingredient names for consistent matching and deduplication. */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Normalizes common cooking units to compact lowercase tokens. */
export function normalizeUnit(unit: string): string {
  const clean = unit.trim().toLowerCase();
  const aliases: Record<string, string> = {
    grams: "g",
    gram: "g",
    kilograms: "kg",
    kilogram: "kg",
    milliliters: "ml",
    milliliter: "ml",
    liters: "l",
    liter: "l",
    tablespoons: "tbsp",
    tablespoon: "tbsp",
    teaspoons: "tsp",
    teaspoon: "tsp",
    cups: "cup",
    pieces: "pcs",
    piece: "pcs",
    cloves: "cloves",
    clove: "cloves",
    cans: "can",
    bunches: "bunch",
  };
  return aliases[clean] ?? clean;
}
