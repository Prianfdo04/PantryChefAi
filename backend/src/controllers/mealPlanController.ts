import type { Request, Response } from "express";
import { z } from "zod";
import { mealPlannerAgentService } from "../services/mealPlannerAgentService";
import type { AgentStepEvent } from "../../../shared/types";

const mealPlanRequestSchema = z.object({
  userId: z.string().trim().min(1).max(64).default("demo-user"),
  prompt: z.string().trim().min(3, "Prompt must be at least 3 characters").max(400),
  dietTags: z.array(z.string().trim().min(1)).max(6).optional(),
  maxPrepMinutes: z.coerce.number().int().positive().max(240).optional(),
  autoAddShoppingList: z.boolean().optional().default(true),
});

export const mealPlanController = {
  async stream(req: Request, res: Response): Promise<void> {
    const parsed = mealPlanRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join("; "),
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const abortController = new AbortController();

    const markAbortedIfDisconnected = () => {
      if (!res.writableEnded && (req.aborted || res.closed)) {
        abortController.abort();
      }
    };

    // Node emits req "close" once the request body finishes draining; only treat it
    // as a disconnect when the client actually aborted or the response socket closed early.
    req.on("aborted", () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });
    req.on("close", markAbortedIfDisconnected);
    res.on("close", () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const isResponseOpen = () =>
      !res.writableEnded && !res.destroyed && !res.closed;

    const emit = (event: AgentStepEvent) => {
      if (!isResponseOpen()) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    const keepaliveTimer = setInterval(() => {
      if (isResponseOpen()) {
        res.write(": keepalive\n\n");
      }
    }, 15000);

    try {
      await mealPlannerAgentService.runMealPlanner(
        parsed.data,
        emit,
        abortController.signal
      );
    } catch (err) {
      if (!abortController.signal.aborted) {
        console.error("[MealPlanController] SSE stream error:", err);
      }
    } finally {
      clearInterval(keepaliveTimer);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }
  },
};
