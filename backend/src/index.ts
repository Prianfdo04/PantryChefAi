import { createApp } from "./app";
import { closeDb, connectDb } from "./config/db";
import { getEnv } from "./config/env";

async function start(): Promise<void> {
  const env = getEnv();
  await connectDb();

  const app = createApp();

  app.get("/", (_req, res) => {
    res.json({ status: "ok", service: "PantryChefAi API" });
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "PantryChefAi API" });
  });

  const server = app.listen(env.PORT, () => {
    console.log(`PantryChefAi backend listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

start().catch((err) => {
  console.error("Failed to start backend server:", err);
  process.exit(1);
});
