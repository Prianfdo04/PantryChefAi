import { getDb } from "../config/db";

export interface AgentRunLog {
  userId: string;
  prompt: string;
  status: "completed" | "failed" | "aborted";
  stepsUsed: number;
  toolsCalled: string[];
  durationMs: number;
  error?: string;
  createdAt: string;
}

export const agentRunRepository = {
  /** Persists a compact execution audit record to agent_runs. */
  async insertRun(log: AgentRunLog): Promise<void> {
    const col = getDb().collection<AgentRunLog>("agent_runs");
    await col.insertOne(log);
  },
};
