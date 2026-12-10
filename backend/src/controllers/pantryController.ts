import type { Request, Response } from "express";
import { z } from "zod";
import { pantryService } from "../services/pantryService";

const userQuerySchema = z.object({
  userId: z.string().trim().min(1).max(64).default("demo-user"),
});

const createPantrySchema = z.object({
  userId: z.string().trim().min(1).max(64).default("demo-user"),
  name: z.string().trim().min(1, "Ingredient name is required").max(80),
  quantity: z.coerce.number().positive("Quantity must be greater than 0"),
  unit: z.string().trim().min(1, "Unit is required").max(24),
  category: z.string().trim().max(40).optional(),
  expiryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
    .nullable()
    .optional(),
});

const idParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const pantryController = {
  async list(req: Request, res: Response): Promise<void> {
    const parsed = userQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid query" });
      return;
    }

    try {
      const items = await pantryService.listPantry(parsed.data.userId);
      res.json({ items });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to fetch pantry items",
      });
    }
  },

  async create(req: Request, res: Response): Promise<void> {
    const parsed = createPantrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join("; "),
      });
      return;
    }

    try {
      const item = await pantryService.addPantryItem(parsed.data);
      res.status(201).json({ item });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to add pantry item",
      });
    }
  },

  async remove(req: Request, res: Response): Promise<void> {
    const paramsParsed = idParamSchema.safeParse(req.params);
    const queryParsed = userQuerySchema.safeParse(req.query);
    if (!paramsParsed.success || !queryParsed.success) {
      res.status(400).json({ error: "Invalid pantry item id or userId" });
      return;
    }

    try {
      const deleted = await pantryService.deletePantryItem(
        queryParsed.data.userId,
        paramsParsed.data.id
      );
      if (!deleted) {
        res.status(404).json({ error: "Pantry item not found" });
        return;
      }
      res.status(200).json({ deleted: true, id: paramsParsed.data.id });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to delete pantry item",
      });
    }
  },
};
