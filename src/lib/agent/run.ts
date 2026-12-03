import { runOfflineAgent } from "./offline-engine";
import { runGeminiAgent } from "./gemini";
import { runMinimaxAgent } from "./minimax";
import type { AgentMode, AgentRequest, AgentResult } from "./types";

/**
 * Resolve agent mode:
 * - explicit AGENT_MODE=minimax|gemini|offline wins
 * - else if MINIMAX_API_KEY is set → minimax
 * - else offline
 */
export function getAgentMode(): AgentMode {
  const raw = (process.env.AGENT_MODE ?? "").trim().toLowerCase();
  if (raw === "minimax" || raw === "gemini" || raw === "offline") {
    return raw;
  }
  if (process.env.MINIMAX_API_KEY?.trim()) {
    return "minimax";
  }
  return "offline";
}

/**
 * Run the returns agent. Never mutates store state — only proposes a decision + draft.
 * Writes require staff approval via the HITL queue.
 */
export async function runReturnsAgent(request: AgentRequest): Promise<AgentResult> {
  const mode = getAgentMode();
  if (mode === "minimax") {
    return runMinimaxAgent(request);
  }
  if (mode === "gemini") {
    return runGeminiAgent(request);
  }
  return runOfflineAgent(request);
}
