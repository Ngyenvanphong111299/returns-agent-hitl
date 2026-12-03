export type AgentDecision = "approve" | "reject" | "escalate";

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

export type AgentResult = {
  decision: AgentDecision;
  reason: string;
  draftReply: string;
  mode: "offline" | "gemini";
  steps: TraceStep[];
  timedOut: boolean;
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
