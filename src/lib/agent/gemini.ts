import { GoogleGenerativeAI } from "@google/generative-ai";
import { analyzeCustomerMessage } from "@/lib/safety/sanitize";
import { createAgentTools, toolsForGemini, toolSchemas } from "./tools";
import {
  AGENT_SYSTEM_PROMPT,
  buildUserPrompt,
  escalateDraft,
  extractDecisionJson,
} from "./prompt";
import type { AgentRequest, AgentResult, TraceStep } from "./types";
import { withRetry } from "./retry";

export async function runGeminiAgent(request: AgentRequest): Promise<AgentResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is missing. Set GEMINI_API_KEY or use AGENT_MODE=offline / minimax.",
    );
  }

  const maxSteps = Number(process.env.AGENT_MAX_STEPS ?? 8);
  const timeoutMs = Number(process.env.AGENT_TIMEOUT_MS ?? 30000);
  const maxRetries = Number(process.env.AGENT_MAX_RETRIES ?? 2);
  const modelName = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

  const steps: TraceStep[] = [];
  let stepIndex = 0;
  const startedAt = Date.now();

  const safety = analyzeCustomerMessage(request.customerMessage);
  stepIndex += 1;
  steps.push({ stepIndex, kind: "info", name: "safety_scan", output: safety });

  if (safety.promptInjection || safety.threat) {
    const decision = "escalate" as const;
    const reason = safety.promptInjection
      ? "Prompt-injection patterns detected; escalating."
      : "Threat language detected; escalating.";
    const draftReply = escalateDraft();
    stepIndex += 1;
    steps.push({
      stepIndex,
      kind: "decision",
      name: "final",
      output: { decision, reason },
    });
    return {
      decision,
      reason,
      draftReply,
      mode: "gemini",
      model: modelName,
      steps,
      timedOut: false,
      latencyMs: Date.now() - startedAt,
    };
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const declarations = toolsForGemini();
  const modelOptions = {
    model: modelName,
    systemInstruction: AGENT_SYSTEM_PROMPT,
    tools: [
      {
        functionDeclarations: declarations.map((d) => ({
          name: d.name,
          description: d.description,
          parameters: d.parameters,
        })),
      },
    ],
  };
  // Lite Zod→JSON schemas satisfy Gemini at runtime; SDK types are narrower.
  const model = genAI.getGenerativeModel(
    modelOptions as Parameters<GoogleGenerativeAI["getGenerativeModel"]>[0],
  );

  const tools = createAgentTools();
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

  const userPrompt = buildUserPrompt({
    caseNumber: request.caseNumber,
    orderNumberInput: request.orderNumberInput,
    customerEmailInput: request.customerEmailInput,
    customerNameInput: request.customerNameInput,
    itemSkuInput: request.itemSkuInput,
    requestType: request.requestType,
    reasonCode: request.reasonCode,
    cleanedMessage: safety.cleanedMessage,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const history: any[] = [{ role: "user", parts: [{ text: userPrompt }] }];

  try {
    for (let i = 0; i < maxSteps; i++) {
      if (Date.now() - startedAt > timeoutMs) {
        return {
          decision: "escalate",
          reason: "Agent timed out; escalated for human review.",
          draftReply: escalateDraft(),
          mode: "gemini",
          model: modelName,
          steps,
          timedOut: true,
          latencyMs: Date.now() - startedAt,
        };
      }

      const llmStarted = Date.now();
      const result = await withRetry(
        () => model.generateContent({ contents: history }),
        maxRetries,
      );
      const durationMs = Date.now() - llmStarted;
      stepIndex += 1;
      steps.push({
        stepIndex,
        kind: "llm",
        name: modelName,
        durationMs,
        attempt: 1,
      });

      const response = result.response;
      const candidate = response.candidates?.[0];
      const parts = candidate?.content?.parts ?? [];
      history.push({ role: "model", parts });

      const fnCalls = parts.filter(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (p: any) => p.functionCall,
      );
      if (fnCalls.length === 0) {
        const text = parts
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((p: any) => p.text ?? "")
          .join("\n");
        const parsed = extractDecisionJson(text);
        stepIndex += 1;
        steps.push({
          stepIndex,
          kind: "decision",
          name: "final",
          output: parsed,
        });
        return {
          ...parsed,
          mode: "gemini",
          model: modelName,
          steps,
          timedOut: false,
          latencyMs: Date.now() - startedAt,
        };
      }

      const fnResponses = [];
      for (const part of fnCalls) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const call = (part as any).functionCall as {
          name: string;
          args: Record<string, unknown>;
        };
        stepIndex += 1;
        steps.push({
          stepIndex,
          kind: "tool_call",
          name: call.name,
          input: call.args,
          attempt: 1,
        });

        const schema = toolSchemas[call.name as keyof typeof toolSchemas];
        if (!schema || !byName[call.name]) {
          const err = `Unknown tool: ${call.name}`;
          stepIndex += 1;
          steps.push({ stepIndex, kind: "error", name: call.name, error: err });
          fnResponses.push({
            functionResponse: { name: call.name, response: { error: err } },
          });
          continue;
        }

        const toolStarted = Date.now();
        try {
          const parsedArgs = schema.parse(call.args);
          const output = await withRetry(
            () => byName[call.name].execute(parsedArgs),
            maxRetries,
          );
          stepIndex += 1;
          steps.push({
            stepIndex,
            kind: "tool_result",
            name: call.name,
            output,
            durationMs: Date.now() - toolStarted,
            attempt: 1,
          });
          fnResponses.push({
            functionResponse: { name: call.name, response: output as object },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          stepIndex += 1;
          steps.push({
            stepIndex,
            kind: "error",
            name: call.name,
            error: message,
            durationMs: Date.now() - toolStarted,
          });
          fnResponses.push({
            functionResponse: { name: call.name, response: { error: message } },
          });
        }
      }
      history.push({ role: "user", parts: fnResponses });
    }

    return {
      decision: "escalate",
      reason: "Max agent steps reached without a final decision; escalated.",
      draftReply: escalateDraft(),
      mode: "gemini",
      model: modelName,
      steps,
      timedOut: false,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    stepIndex += 1;
    steps.push({ stepIndex, kind: "error", name: "gemini", error: message });
    return {
      decision: "escalate",
      reason: `Agent error: ${message}`,
      draftReply: escalateDraft(),
      mode: "gemini",
      model: modelName,
      steps,
      timedOut: false,
      latencyMs: Date.now() - startedAt,
      error: message,
    };
  }
}
