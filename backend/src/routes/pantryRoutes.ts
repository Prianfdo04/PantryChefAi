import { Router } from "express";
import { pantryController } from "../controllers/pantryController";

export const pantryRoutes = Router();

pantryRoutes.get("/", pantryController.list);
pantryRoutes.post("/", pantryController.create);
pantryRoutes.delete("/:id", pantryController.remove);
