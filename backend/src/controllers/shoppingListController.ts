import type { Request, Response } from "express";
import { z } from "zod";
import { shoppingListService } from "../services/shoppingListService";

const userQuerySchema = z.object({
  userId: z.string().trim().min(1).max(64).default("demo-user"),
});

const idParamSchema = z.object({
  id: z.string().trim().min(1),
});

const patchSchema = z.object({
  userId: z.string().trim().min(1).max(64).default("demo-user"),
  checked: z.boolean(),
});

export const shoppingListController = {
  async list(req: Request, res: Response): Promise<void> {
    const parsed = userQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid userId" });
      return;
    }

    try {
      const items = await shoppingListService.listItems(parsed.data.userId);
      res.json({ items });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to load shopping list",
      });
    }
  },

  async toggle(req: Request, res: Response): Promise<void> {
    const paramsParsed = idParamSchema.safeParse(req.params);
    const bodyParsed = patchSchema.safeParse(req.body);
    if (!paramsParsed.success || !bodyParsed.success) {
      res.status(400).json({ error: "Invalid shopping list update payload" });
      return;
    }

    try {
      const updated = await shoppingListService.toggleChecked(
        bodyParsed.data.userId,
        paramsParsed.data.id,
        bodyParsed.data.checked
      );
      if (!updated) {
        res.status(404).json({ error: "Shopping list item not found" });
        return;
      }
      res.json({ updated: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to update item",
      });
    }
  },

  async remove(req: Request, res: Response): Promise<void> {
    const paramsParsed = idParamSchema.safeParse(req.params);
    const queryParsed = userQuerySchema.safeParse(req.query);
    if (!paramsParsed.success || !queryParsed.success) {
      res.status(400).json({ error: "Invalid shopping list item id or userId" });
      return;
    }

    try {
      const deleted = await shoppingListService.deleteItem(
        queryParsed.data.userId,
        paramsParsed.data.id
      );
      if (!deleted) {
        res.status(404).json({ error: "Shopping list item not found" });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to delete item",
      });
    }
  },
};
