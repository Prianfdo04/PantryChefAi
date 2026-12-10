---
name: nodejs-mongodb-architecture
description: Enforces layered Node.js backend architecture, Zod validation, MongoDB Atlas connection pooling, and indexing rules for PantryChefAi API endpoints and repositories. Use when creating or modifying backend routes, controllers, services, repositories, or MongoDB queries.
---

# Node.js & MongoDB Architecture Skill

Follow these architectural and database conventions when creating or modifying PantryChefAi backend code:

1. **4-Layer Architecture**:
   - `routes/`: Define Express routes and attach controller handlers only.
   - `controllers/`: Perform Zod request validation and map service results/errors to HTTP status codes (or SSE responses) only. Never embed business logic or direct DB calls here.
   - `services/`: Implement business logic, ingredient unit/name normalization, shopping-list deduplication, and agent orchestration.
   - `repositories/`: Encapsulate all official `mongodb` driver queries and index creation.

2. **Connection Pooling**:
   - Reuse a single `MongoClient` initialized at server startup (`backend/src/config/db.ts`) configured for MongoDB Atlas M0 Free Tier connection pooling (`maxPoolSize`, `minPoolSize`, `serverSelectionTimeoutMS`).
   - Never open or close a `MongoClient` per HTTP request.

3. **Multi-Tenant Scoping & Normalization**:
   - Scope all `pantry_items`, `shopping_lists`, and `agent_runs` queries and mutations by `userId`.
   - Normalize ingredient names consistently via `trim().toLowerCase()`.

4. **Required Indexes**:
   - `pantry_items`: `{ userId: 1, expiryDate: 1 }` and `{ userId: 1, normalizedName: 1 }`
   - `shopping_lists`: `{ userId: 1, normalizedName: 1 }`
   - `agent_runs`: `{ userId: 1, createdAt: -1 }`

5. **Input Validation**:
   - Never write raw `req.body`, `req.params`, or `req.query` into MongoDB without prior Zod validation.
