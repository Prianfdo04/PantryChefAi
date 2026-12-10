# PantryChefAi — Architecture & Codebase Guide

## 1. End-to-End System Flow

```text
+-----------------------------------------------------------------------------------+
|                                   frontend/                                       |
|  Next.js App Router + React + TypeScript + Tailwind CSS                           |
|                                                                                   |
|  app/page.tsx (Server Component)                                                  |
|    +-- initial SSR fetch via lib/api.ts                                           |
|    +-- DashboardShell.tsx ("use client")                                          |
|          |-- PantryPanel.tsx      (Pantry CRUD + Expiry + Shopping List tab)      |
|          +-- MealPlannerPanel.tsx (SSE fetch + AbortController + Live Tool Feed)  |
+-----------------------------------------+-----------------------------------------+
                                          |
          HTTP REST (/api/pantry, /api/shopping-list)
          & SSE Stream (POST /api/meal-plan/stream)
                                          |
                     [ shared/types.ts: Shared TS Contracts ]
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                                    backend/                                       |
|  Node.js + Express + TypeScript (4-Layer Architecture)                            |
|                                                                                   |
|  1. routes/          Express route bindings                                       |
|       |                                                                           |
|       v                                                                           |
|  2. controllers/     Zod request validation, HTTP status & SSE stream framing     |
|       |                                                                           |
|       v                                                                           |
|  3. services/        Normalization, missing-ingredient math, dedup,               |
|       |              and mealPlannerAgentService (MAX_AGENT_STEPS = 4)            |
|       |                    |                                  |                   |
|       v                    v                                  v                   |
|  4. repositories/    GoogleGenAI (@google/genai)       Gemini Models              |
|     (mongodb driver)   - embedText()                   - gemini-embedding-001     |
|       |                - generateContent()             - gemini-3.5-flash-lite    |
+-------+---------------------------------------------------------------------------+
        |
        | Singleton MongoClient (Atlas M0 connection pool: config/db.ts)
        v
+-----------------------------------------------------------------------------------+
|                          MongoDB Atlas (db: pantrychef_ai)                        |
|                                                                                   |
|  - pantry_items    Indexes: { userId: 1, expiryDate: 1 },                         |
|                             { userId: 1, normalizedName: 1 }                      |
|  - recipes         Atlas Vector Search index: "vector_index" on embedding (768d)  |
|                    with filter fields: dietTags, prepMinutes                      |
|  - shopping_lists  Unique index: { userId: 1, normalizedName: 1 }                 |
|  - agent_runs      Index: { userId: 1, createdAt: -1 }                            |
+-----------------------------------------------------------------------------------+
```

---

## 2. File-by-File Guide

### Root & Shared Contracts
- **`REQUIREMENTS.md`**: Product scope, MongoDB collection schemas, compound indexes, Atlas `vector_index` JSON definition, agent tool specifications, environment variables, and local runbook.
- **`shared/types.ts`**: Shared TypeScript interfaces (`PantryItem`, `Recipe`, `RecipeIngredient`, `ShoppingListItem`, `MissingIngredient`, `PlannedMeal`, `MealPlanResponse`, `AgentStepEvent`) consumed by both `backend/` and `frontend/`.
- **`.gitignore`**: Root Git ignore rules covering `node_modules/`, `dist/`, `.next/`, `.env`, `.env.*` (while allowing `.env.example`), and build artifacts.

### Antigravity Skills (`.agent/skills/`)
- **`.agent/skills/nodejs-mongodb-architecture/SKILL.md`**: Enforces the 4-layer backend structure, Zod validation, `userId` scoping, ingredient normalization, singleton `MongoClient` pooling, and required MongoDB indexes.
- **`.agent/skills/gemini-rag-agent/SKILL.md`**: Defines rules for `@google/genai`, `gemini-3.5-flash-lite` (`thinkingLevel: "MEDIUM"`, no custom sampling/penalty flags), `gemini-embedding-001`, stage-1 `$vectorSearch`, atomic tools, `MAX_AGENT_STEPS = 4`, and `agent_runs` logging.
- **`.agent/skills/nextjs-sse-streaming/SKILL.md`**: Enforces App Router Server vs. Client Component boundaries, SSE `text/event-stream` incremental parsing with `AbortController` cleanup, and keeping secrets out of `NEXT_PUBLIC_*`.

### Backend (`backend/`)
- **`backend/.env.example`**: Safe template documenting `PORT`, `MONGODB_URI`, `DB_NAME`, `GEMINI_API_KEY`, and `CORS_ORIGIN`.
- **`backend/tsconfig.json` & `backend/package.json`**: TypeScript compiler configuration and scripts (`dev`, `build`, `start`, `seed`, `typecheck`).
- **`backend/src/index.ts`**: Server entrypoint; connects the MongoDB pool, exposes `GET /` and `GET /health` (`{ status: "ok", service: "PantryChefAi API" }`), starts Express, and handles graceful shutdown (`SIGINT`/`SIGTERM`).
- **`backend/src/server.ts`**: Compatibility shim forwarding to `src/index.ts`.
- **`backend/src/app.ts`**: Express application setup (CORS, `256kb` JSON body parser, and `/api/pantry`, `/api/shopping-list`, `/api/meal-plan` route mounts).
- **`backend/src/config/`**:
  - `env.ts`: Zod schema validating and caching required environment variables at startup.
  - `db.ts`: Singleton `MongoClient` configured for Atlas M0 pooling (`maxPoolSize: 10`, `minPoolSize: 1`) and `ensureIndexes()` setup.
  - `gemini.ts`: Singleton `GoogleGenAI` client, model constants (`gemini-3.5-flash-lite`, `gemini-embedding-001`, `768` dims), and `embedText()`.
- **`backend/src/utils/normalize.ts`**: Ingredient name (`trim().toLowerCase()`) and unit alias normalization (`grams` -> `g`, `tablespoon` -> `tbsp`, etc.).
- **`backend/src/routes/`**: Thin Express routers mapping HTTP paths to controllers (`pantryRoutes.ts`, `shoppingListRoutes.ts`, `mealPlanRoutes.ts`).
- **`backend/src/controllers/`**:
  - `pantryController.ts`: Zod validation and HTTP responses for `GET /api/pantry`, `POST /api/pantry`, and `DELETE /api/pantry/:id`.
  - `shoppingListController.ts`: Zod validation and HTTP responses for `GET /api/shopping-list`, `PATCH /api/shopping-list/:id`, and `DELETE /api/shopping-list/:id`.
  - `mealPlanController.ts`: Zod validation for `POST /api/meal-plan/stream`, SSE response headers, `: keepalive` heartbeat, disconnect detection (`req.on("aborted")`, `res.on("close")` when `!res.writableEnded`), and `emit()` guards.
- **`backend/src/services/`**:
  - `pantryService.ts`: Expiry-first sorting, compact pantry projection for LLM context efficiency, and item creation/deletion.
  - `recipeService.ts`: Embeds search queries, executes `$vectorSearch`, and computes missing ingredient quantities (including `kg`/`g` and `l`/`ml` metric conversions) against pantry stock.
  - `shoppingListService.ts`: In-memory deduplication by `normalizedName` + unit before upserting into MongoDB.
  - `mealPlannerAgentService.ts`: Runs the bounded Gemini tool-calling loop (`MAX_AGENT_STEPS = 4`), executes the 4 atomic tools, emits live `AgentStepEvent`s, enforces `responseSchema` JSON output, and logs runs to `agent_runs`.
- **`backend/src/repositories/`**:
  - `pantryRepository.ts`: `mongodb` driver CRUD on `pantry_items` scoped by `userId`.
  - `recipeRepository.ts`: Stage-1 `$vectorSearch` aggregation pipeline on `recipes.embedding`, ID lookups, and slug-based idempotent upserts.
  - `shoppingListRepository.ts`: Deduplicated upserts, check-off toggles, and deletions on `shopping_lists`.
  - `agentRunRepository.ts`: Inserts audit records (`status`, `stepsUsed`, `toolsCalled`, `durationMs`, `error`) into `agent_runs`.
- **`backend/src/scripts/seedRecipes.ts`**: CLI seed script (`npm run seed`) that embeds 10 sample recipes via `gemini-embedding-001` and upserts them into `recipes`.

### Frontend (`frontend/`)
- **`frontend/next.config.ts`**: Next.js 16 config with Turbopack Tailwind loader and `turbopackPluginRuntimeStrategy: "workerThreads"`.
- **`frontend/lib/api.ts`**: Typed REST fetch helpers (`fetchPantryItems`, `createPantryItem`, `deletePantryItem`, `fetchShoppingList`, `toggleShoppingItem`, `deleteShoppingItem`) and `getApiBaseUrl()`.
- **`frontend/app/layout.tsx` & `frontend/app/globals.css`**: Root metadata, Geist fonts, and Tailwind CSS setup.
- **`frontend/app/page.tsx`**: Server Component loading initial pantry and shopping list data inside `<Suspense>` and rendering the dashboard header.
- **`frontend/components/DashboardShell.tsx`**: Client coordinator keeping `PantryPanel` and `MealPlannerPanel` synchronized (refreshing the shopping list when the agent adds missing groceries).
- **`frontend/components/PantryPanel.tsx`**: Left panel for adding/removing pantry items with expiry badges (`Expired`, `Expires in Xd`, `Exp ...`) and managing the deduplicated Shopping List tab.
- **`frontend/components/MealPlannerPanel.tsx`**: Right panel with prompt input, quick chips, diet/prep-time filters, `AbortController`-managed SSE stream reader, live tool-step feed, and structured recipe/missing-ingredient cards.

---

## 3. How LLM, Embeddings, RAG & the Bounded Agent Work Together

1. **Offline / Seed Embeddings (`gemini-embedding-001`)**:
   - `seedRecipes.ts` serializes each recipe's title, description, diet tags, prep time, and ingredient names into a compact text string and calls `embedText()` (`outputDimensionality: 768`).
   - Vectors are stored in MongoDB Atlas `recipes.embedding`, indexed by `vector_index` (cosine similarity) alongside filter fields (`dietTags`, `prepMinutes`).

2. **Real-Time Query & Vector RAG (`$vectorSearch`)**:
   - When the user asks for meal ideas, `mealPlannerAgentService` starts a bounded `gemini-3.5-flash-lite` loop (`MAX_AGENT_STEPS = 4`) configured with `thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM }` and no custom sampling/penalty overrides.
   - Instead of stuffing all recipes into the prompt, Gemini calls `get_pantry_items` first (receiving compact items sorted by soonest expiry) and then `search_recipes_vector`.
   - `recipeService.searchRecipes()` embeds the semantic query with `gemini-embedding-001` and runs `$vectorSearch` as stage 1 on `recipes.embedding` with optional `dietTags` and `maxPrepMinutes` pre-filters, stripping `embedding` vectors from results and discarding matches with `score < 0.55`.

3. **Deterministic Tool Execution & Structured Output**:
   - Gemini passes selected recipe IDs to `compute_missing_ingredients`, which deterministically compares normalized ingredient names and metric quantities against `pantry_items` in Node.js (avoiding LLM arithmetic errors).
   - If requested and items are missing, Gemini calls `add_shopping_list_items`, which deduplicates and upserts groceries into `shopping_lists`.
   - Each reasoning step, tool call, and compact tool result streams immediately over SSE (`text/event-stream`) to React.
   - Once tool calls finish (or step 4 completes), a final `generateContent` call with `responseMimeType: "application/json"` and `responseSchema` formats the verified tool outputs into `MealPlanResponse`, and the run metadata is recorded in `agent_runs`.
