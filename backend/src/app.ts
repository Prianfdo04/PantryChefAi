import cors from "cors";
import express from "express";
import { getEnv } from "./config/env";
import { pantryRoutes } from "./routes/pantryRoutes";
import { shoppingListRoutes } from "./routes/shoppingListRoutes";
import { mealPlanRoutes } from "./routes/mealPlanRoutes";

export function createApp() {
  const env = getEnv();
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((s) => s.trim()),
      credentials: false,
    })
  );
  app.use(express.json({ limit: "256kb" }));

  app.use("/api/pantry", pantryRoutes);
  app.use("/api/shopping-list", shoppingListRoutes);
  app.use("/api/meal-plan", mealPlanRoutes);

  return app;
}
