---
name: gemini-rag-agent
description: Implements PantryChefAi recipe RAG retrieval via MongoDB Atlas $vectorSearch and bounded Gemini function-calling agent loops using @google/genai. Use when building embeddings, vector search pipelines, tool declarations, structured meal-plan outputs, or agent logs.
---

# Gemini RAG & Bounded Agent Skill

Follow these rules when implementing embeddings, vector retrieval, and Gemini agent orchestration for PantryChefAi:

1. **Official SDK & Models**:
   - Use `@google/genai` (`new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })`).
   - Use `gemini-3.5-flash-lite` for agent tool orchestration and final structured meal-plan generation with `thinkingConfig: { thinkingLevel: "MEDIUM" }` and no custom sampling/penalty parameters (`temperature`, `topP`, `topK`, `frequencyPenalty`, `presencePenalty`).
   - Use `gemini-embedding-001` for generating recipe and query embeddings.

2. **MongoDB Atlas Vector Search (`$vectorSearch`)**:
   - Run `$vectorSearch` as stage 1 on `recipes.embedding` (index name `vector_index`) with optional pre-filters (`dietTags`, `maxPrepMinutes`).
   - Project compact recipe fields (exclude large `embedding` arrays from results) and discard low-score matches below a similarity threshold.

3. **Atomic Agent Tools**:
   - `get_pantry_items`: Fetch compact pantry items scoped by `userId`, ordered by expiry date.
   - `search_recipes_vector`: Embed query text and retrieve top matching recipes via `$vectorSearch`.
   - `compute_missing_ingredients`: Compare recipe ingredients against normalized pantry items and compute missing quantities/items.
   - `add_shopping_list_items`: Upsert and deduplicate missing ingredients into `shopping_lists` for the `userId`.

4. **Bounded Execution & Structured Output**:
   - Cap the tool-calling loop at `MAX_AGENT_STEPS = 4`.
   - Produce the final meal plan with `responseMimeType: "application/json"` and `responseSchema` matching `MealPlanResponse`.
   - Log every agent run (steps, tools called, status, duration, error) to `agent_runs`.
   - Do not install LangChain or stuff the entire recipe collection into the prompt.
