import { Router } from "express";
import { mealPlanController } from "../controllers/mealPlanController";

export const mealPlanRoutes = Router();

mealPlanRoutes.post("/stream", mealPlanController.stream);
