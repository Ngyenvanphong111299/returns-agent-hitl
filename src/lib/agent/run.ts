import { runOfflineAgent } from "./offline-engine";
import { runGeminiAgent } from "./gemini";
import type { AgentRequest, AgentResult } from "./types";

export function getAgentMode(): "offline" | "gemini" {
  const mode = (process.env.AGENT_MODE ?? "offline").toLowerCase();
  return mode === "gemini" ? "gemini" : "offline";
}

/**
 * Run the returns agent. Never mutates store state — only proposes a decision + draft.
 * Writes require staff approval via the HITL queue.
 */
export async function runReturnsAgent(request: AgentRequest): Promise<AgentResult> {
  const mode = getAgentMode();
  if (mode === "gemini") {
    return runGeminiAgent(request);
  }
  return runOfflineAgent(request);
}
