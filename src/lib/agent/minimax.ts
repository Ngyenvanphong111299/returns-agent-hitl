import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionMessageParam,
} from "openai/resources/chat/completions";
import { analyzeCustomerMessage } from "@/lib/safety/sanitize";
import { createAgentTools, toolsForGemini, toolSchemas } from "./tools";
import {
  AGENT_SYSTEM_PROMPT,
  buildUserPrompt,
  escalateDraft,
  extractDecisionJson,
} from "./prompt";
import type { AgentRequest, AgentResult, TokenUsage, TraceStep } from "./types";
import { withRetry } from "./retry";

const DEFAULT_BASE_URL = "https://api.minimax.io/v1";
const DEFAULT_MODEL = "MiniMax-M3.1-Flash";

function emptyUsage(): TokenUsage {
  return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
}

function addUsage(
  total: TokenUsage,
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null,
) {
  if (!usage) return;
  total.promptTokens += usage.prompt_tokens ?? 0;
  total.completionTokens += usage.completion_tokens ?? 0;
  total.totalTokens += usage.total_tokens ?? 0;
}

function openaiTools() {
  return toolsForGemini().map((d) => ({
    type: "function" as const,
    function: {
      name: d.name,
      description: d.description,
      parameters: d.parameters,
    },
  }));
}

/**
 * MiniMax via OpenAI-compatible Chat Completions + tools.
 * Docs: https://platform.minimax.io/docs/api-reference/text-openai-api
 * Base URL default: https://api.minimax.io/v1
 */
export async function runMinimaxAgent(request: AgentRequest): Promise<AgentResult> {
  const apiKey = process.env.MINIMAX_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "MINIMAX_API_KEY is missing. Set MINIMAX_API_KEY (and optionally MINIMAX_MODEL, MINIMAX_BASE_URL) or use AGENT_MODE=offline.",
    );
  }

  const maxSteps = Number(process.env.AGENT_MAX_STEPS ?? 8);
  const timeoutMs = Number(process.env.AGENT_TIMEOUT_MS ?? 45000);
  const maxRetries = Number(process.env.AGENT_MAX_RETRIES ?? 2);
  const modelName = process.env.MINIMAX_MODEL?.trim() || DEFAULT_MODEL;
  const baseURL = process.env.MINIMAX_BASE_URL?.trim() || DEFAULT_BASE_URL;

  const steps: TraceStep[] = [];
  let stepIndex = 0;
  const startedAt = Date.now();
  const usage = emptyUsage();

  const safety = analyzeCustomerMessage(request.customerMessage);
  stepIndex += 1;
  steps.push({ stepIndex, kind: "info", name: "safety_scan", output: safety });

  if (safety.promptInjection || safety.threat) {
    const decision = "escalate" as const;
    const reason = safety.promptInjection
      ? "Prompt-injection patterns detected; escalating."
      : "Threat language detected; escalating.";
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
      draftReply: escalateDraft(),
      mode: "minimax",
      model: modelName,
      steps,
      timedOut: false,
      latencyMs: Date.now() - startedAt,
      usage,
    };
  }

  const client = new OpenAI({
    apiKey,
    baseURL,
    timeout: timeoutMs,
    maxRetries: 0, // we handle retries ourselves with backoff
  });

  const tools = createAgentTools();
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const toolDefs = openaiTools();

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: AGENT_SYSTEM_PROMPT },
    {
      role: "user",
      content: buildUserPrompt({
        caseNumber: request.caseNumber,
        orderNumberInput: request.orderNumberInput,
        customerEmailInput: request.customerEmailInput,
        customerNameInput: request.customerNameInput,
        itemSkuInput: request.itemSkuInput,
        requestType: request.requestType,
        reasonCode: request.reasonCode,
        cleanedMessage: safety.cleanedMessage,
      }),
    },
  ];

  try {
    for (let i = 0; i < maxSteps; i++) {
      if (Date.now() - startedAt > timeoutMs) {
        return {
          decision: "escalate",
          reason: "Agent timed out; escalated for human review.",
          draftReply: escalateDraft(),
          mode: "minimax",
          model: modelName,
          steps,
          timedOut: true,
          latencyMs: Date.now() - startedAt,
          usage,
        };
      }

      const llmStarted = Date.now();
      const completion = (await withRetry(
        () =>
          client.chat.completions.create({
            model: modelName,
            messages,
            tools: toolDefs,
            tool_choice: "auto",
            // Keep thinking shallow for returns triage latency
            reasoning_effort: "low",
            max_completion_tokens: 2048,
            stream: false,
          }),
        maxRetries,
      )) as ChatCompletion;
      const durationMs = Date.now() - llmStarted;
      addUsage(usage, completion.usage);
      stepIndex += 1;
      steps.push({
        stepIndex,
        kind: "llm",
        name: modelName,
        durationMs,
        attempt: 1,
        output: {
          finish_reason: completion.choices[0]?.finish_reason,
          usage: completion.usage ?? null,
        },
      });

      const message = completion.choices[0]?.message;
      if (!message) {
        throw new Error("MiniMax returned an empty message");
      }

      // Preserve full assistant message (incl. tool_calls / reasoning) per MiniMax docs
      messages.push(message as ChatCompletionMessageParam);

      const toolCalls = message.tool_calls ?? [];
      if (toolCalls.length === 0) {
        const text = message.content ?? "";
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
          mode: "minimax",
          model: modelName,
          steps,
          timedOut: false,
          latencyMs: Date.now() - startedAt,
          usage,
        };
      }

      for (const call of toolCalls) {
        if (call.type !== "function") continue;
        const name = call.function.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call.function.arguments || "{}") as Record<
            string,
            unknown
          >;
        } catch {
          args = {};
        }

        stepIndex += 1;
        steps.push({
          stepIndex,
          kind: "tool_call",
          name,
          input: args,
          attempt: 1,
        });

        const schema = toolSchemas[name as keyof typeof toolSchemas];
        const toolStarted = Date.now();
        let toolContent: string;
        try {
          if (!schema || !byName[name]) {
            throw new Error(`Unknown tool: ${name}`);
          }
          const parsedArgs = schema.parse(args);
          const output = await withRetry(
            () => byName[name].execute(parsedArgs),
            maxRetries,
          );
          stepIndex += 1;
          steps.push({
            stepIndex,
            kind: "tool_result",
            name,
            output,
            durationMs: Date.now() - toolStarted,
            attempt: 1,
          });
          toolContent = JSON.stringify(output);
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          stepIndex += 1;
          steps.push({
            stepIndex,
            kind: "error",
            name,
            error: errMsg,
            durationMs: Date.now() - toolStarted,
          });
          toolContent = JSON.stringify({ error: errMsg });
        }

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: toolContent,
        });
      }
    }

    return {
      decision: "escalate",
      reason: "Max agent steps reached without a final decision; escalated.",
      draftReply: escalateDraft(),
      mode: "minimax",
      model: modelName,
      steps,
      timedOut: false,
      latencyMs: Date.now() - startedAt,
      usage,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    stepIndex += 1;
    steps.push({ stepIndex, kind: "error", name: "minimax", error: message });
    return {
      decision: "escalate",
      reason: `Agent error: ${message}`,
      draftReply: escalateDraft(),
      mode: "minimax",
      model: modelName,
      steps,
      timedOut: false,
      latencyMs: Date.now() - startedAt,
      usage,
      error: message,
    };
  }
}
