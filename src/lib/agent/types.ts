export type AgentDecision = "approve" | "reject" | "escalate";

export type AgentMode = "minimax" | "gemini" | "offline";

export type AgentRequest = {
  caseId: string;
  caseNumber: string;
  orderNumberInput: string;
  customerEmailInput: string;
  customerNameInput?: string | null;
  itemSkuInput?: string | null;
  requestType: "return" | "exchange";
  reasonCode: string;
  customerMessage: string;
};

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type AgentResult = {
  decision: AgentDecision;
  reason: string;
  draftReply: string;
  mode: AgentMode;
  model?: string;
  steps: TraceStep[];
  timedOut: boolean;
  latencyMs?: number;
  usage?: TokenUsage;
  error?: string;
};

export type TraceStep = {
  stepIndex: number;
  kind: "tool_call" | "tool_result" | "decision" | "llm" | "error" | "info";
  name?: string;
  input?: unknown;
  output?: unknown;
  error?: string;
  durationMs?: number;
  attempt?: number;
};

export type ToolDefinition = {
  name: string;
  description: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  schema: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  execute: (args: any) => Promise<unknown>;
};
