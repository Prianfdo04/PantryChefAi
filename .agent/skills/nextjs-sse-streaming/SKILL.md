---
name: nextjs-sse-streaming
description: Builds Next.js App Router UI components, TypeScript contracts, and Server-Sent Events (SSE) progress streaming for PantryChefAi meal planning. Use when creating Next.js pages, client components, API proxy route handlers, or live agent tool-status feeds.
---

# Next.js App Router & SSE Streaming Skill

Follow these conventions when building the PantryChefAi Next.js frontend:

1. **SSE Streaming Contract**:
   - Stream agent progress events (`step`, `tool_call`, `tool_result`, `final_plan`, `error`) over `text/event-stream` with `Cache-Control: no-cache, no-transform` and `Connection: keep-alive`.
   - Parse SSE frames incrementally in React so the UI renders live tool steps as they arrive.

2. **Server vs. Client Component Boundaries**:
   - Keep initial data loading and page shell layout in Next.js App Router Server Components (`app/page.tsx`).
   - Isolate interactive pantry forms and SSE meal-planner panels in `"use client"` components.
   - Always wire `AbortController` cleanup on unmount or when cancelling/re-starting an SSE meal-plan request.

3. **Security & Secrets**:
   - Never place `GEMINI_API_KEY` or `MONGODB_URI` in `NEXT_PUBLIC_*` environment variables or client-side bundles.
   - Use server-side `BACKEND_URL` in Next.js Route Handlers or a safe public backend base URL (`NEXT_PUBLIC_API_URL`) without any credentials.
