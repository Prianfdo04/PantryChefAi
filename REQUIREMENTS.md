# PantryChefAi — Requirements & Architecture

## 1. Product Scope
PantryChefAi is a Smart Ingredient & Meal Planner designed to reduce food waste and automate grocery planning:
- **Pantry Inventory CRUD & Expiry Tracking**: Users can add, view, and delete pantry items with quantities, units, categories, and optional expiry dates. Items are ordered by soonest expiry so expiring ingredients are surfaced first.
- **Semantic Recipe RAG Search**: Recipes are stored in MongoDB Atlas with vector embeddings (`gemini-embedding-001`) and retrieved via Atlas Vector Search (`$vectorSearch`) with optional dietary (`dietTags`) and prep-time (`maxPrepMinutes`) pre-filters.
- **Missing-Ingredient Calculation**: Compares candidate recipe ingredients against normalized pantry quantities (`trim().toLowerCase()`) to determine exact missing amounts.
- **Deduplicated Shopping List Updates**: Missing ingredients can be added to a user-scoped `shopping_lists` collection with automatic deduplication and quantity aggregation by `normalizedName`.
- **Real-Time SSE Meal Planning**: A bounded Gemini agent (`gemini-3.5-flash-lite` with `thinkingLevel: "MEDIUM"`) plans meals using atomic tools and streams step-by-step progress (`step`, `tool_call`, `tool_result`, `final_plan`, `error`) to the Next.js UI over Server-Sent Events (SSE).

---

## 2. Architecture & Separation of Concerns
- **Frontend (`frontend/`)**: Next.js App Router + React + TypeScript + Tailwind CSS.
  - Server Components handle initial shell/data loading; `"use client"` components manage interactive pantry forms and the SSE meal planner with `AbortController` cleanup.
  - Never exposes `GEMINI_API_KEY` or `MONGODB_URI` in `NEXT_PUBLIC_*` variables.
- **Backend (`backend/`)**: Standalone Node.js + Express + TypeScript organized into 4 strict layers:
  - `routes/` -> `controllers/` (Zod validation & HTTP/SSE status mapping only) -> `services/` (business logic, normalization, deduplication, Gemini agent loop) -> `repositories/` (all `mongodb` driver queries and indexes).
  - Reuses a single `MongoClient` singleton initialized at startup (`backend/src/config/db.ts`) tuned for Atlas M0 pooling.
- **Shared Contracts (`shared/types.ts`)**: Common TypeScript interfaces (`PantryItem`, `Recipe`, `ShoppingListItem`, `MealPlanResponse`, `AgentStepEvent`) shared across backend and frontend.

---

## 3. MongoDB Atlas Collections, Indexes & Vector Search

### Collections
1. **`pantry_items`**
   - Fields: `_id`, `userId`, `name`, `normalizedName`, `quantity`, `unit`, `category`, `expiryDate`, `createdAt`, `updatedAt`
   - Indexes:
     - `{ userId: 1, expiryDate: 1 }`
     - `{ userId: 1, normalizedName: 1 }`
2. **`recipes`**
   - Fields: `_id`, `title`, `description`, `dietTags`, `prepMinutes`, `servings`, `ingredients`, `instructions`, `embedding` (`number[]`, 768 dimensions)
   - Vector Search Index (`vector_index`) on `embedding`
3. **`shopping_lists`**
   - Fields: `_id`, `userId`, `name`, `normalizedName`, `quantity`, `unit`, `sourceRecipes`, `checked`, `updatedAt`
   - Indexes:
     - `{ userId: 1, normalizedName: 1 }` (unique)
4. **`agent_runs`**
   - Fields: `_id`, `userId`, `prompt`, `status`, `stepsUsed`, `toolsCalled`, `durationMs`, `error`, `createdAt`
   - Indexes:
     - `{ userId: 1, createdAt: -1 }`

### Atlas Vector Search Index JSON (`vector_index` on `recipes`)
Create a Vector Search index named **`vector_index`** on the `recipes` collection in MongoDB Atlas:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "dietTags"
    },
    {
      "type": "filter",
      "path": "prepMinutes"
    }
  ]
}
```

---

## 4. Gemini Agent Tools, Bounded Loop & Free-Tier Efficiency
- **SDK & Models**: Official `@google/genai` with `gemini-3.5-flash-lite` (`thinkingConfig: { thinkingLevel: "MEDIUM" }`, no custom sampling/penalty overrides) for tool orchestration & structured output, and `gemini-embedding-001` (`outputDimensionality: 768`).
- **Bounded Loop**: Hard-capped at `MAX_AGENT_STEPS = 4`.
- **Atomic Tools**:
  1. `get_pantry_items`: Returns compact pantry items for the `userId`, sorted by earliest `expiryDate`.
  2. `search_recipes_vector`: Embeds the search query and runs `$vectorSearch` on `recipes.embedding` with optional `dietTags` and `maxPrepMinutes` pre-filters, discarding low-score matches (`score < 0.55`).
  3. `compute_missing_ingredients`: Computes missing quantities by comparing recipe ingredients against the user's normalized pantry items.
  4. `add_shopping_list_items`: Upserts and deduplicates missing ingredients into `shopping_lists` for the `userId`.
- **Structured Final Output**: After tool calls complete (or step limit is reached), Gemini generates the final `MealPlanResponse` using `responseMimeType: "application/json"` and `responseSchema`.
- **Token Efficiency Rules**:
  - Never stuff the full recipe database into prompts; retrieve only top-k vector matches (`limit <= 5`).
  - Omit `embedding` arrays and verbose metadata from tool responses and LLM context.
  - Log every execution to `agent_runs`.

---

## 5. Environment Variables & Local Verification

### Backend (`backend/.env`)
- `PORT=4000`
- `MONGODB_URI=` (MongoDB Atlas M0 connection string)
- `DB_NAME=pantrychef_ai`
- `GEMINI_API_KEY=` (Google AI Studio / Gemini API key)

### Frontend (`frontend/.env.local`, optional)
- `NEXT_PUBLIC_API_URL=http://localhost:4000` (defaults to `http://localhost:4000` if unset)

### Local Run & Verification Steps
1. Configure `backend/.env` from `backend/.env.example` with your Atlas URI and Gemini API key.
2. Create the `vector_index` Atlas Vector Search index on `pantrychef_ai.recipes` using the JSON above.
3. Seed sample recipes with embeddings:
   ```bash
   cd backend
   npm run seed
   ```
4. Start the backend server:
   ```bash
   cd backend
   npm run dev
   ```
5. Start the Next.js frontend:
   ```bash
   cd frontend
   npm run dev
   ```
6. Open `http://localhost:3000`, add pantry items with expiry dates, submit a meal planning request, watch live SSE tool steps stream in, and inspect the structured meal cards and missing-ingredient shopping list.
