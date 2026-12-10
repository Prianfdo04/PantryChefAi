import { GoogleGenAI } from "@google/genai";
import { getEnv } from "./env";

export const GEMINI_AGENT_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMENSIONS = 768;

let aiClient: GoogleGenAI | null = null;

/** Returns the singleton GoogleGenAI SDK client. */
export function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const { GEMINI_API_KEY } = getEnv();
    aiClient = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  }
  return aiClient;
}

/** Generates a 768-dimensional embedding vector using gemini-embedding-001. */
export async function embedText(text: string): Promise<number[]> {
  const ai = getGeminiClient();
  const response = await ai.models.embedContent({
    model: GEMINI_EMBEDDING_MODEL,
    contents: text,
    config: {
      outputDimensionality: EMBEDDING_DIMENSIONS,
    },
  });

  const values = response.embeddings?.[0]?.values;
  if (!values || values.length === 0) {
    throw new Error("Failed to generate embedding values from Gemini.");
  }
  return values;
}
