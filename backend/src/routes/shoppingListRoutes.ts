import { Router } from "express";
import { shoppingListController } from "../controllers/shoppingListController";

export const shoppingListRoutes = Router();

shoppingListRoutes.get("/", shoppingListController.list);
shoppingListRoutes.patch("/:id", shoppingListController.toggle);
shoppingListRoutes.delete("/:id", shoppingListController.remove);
