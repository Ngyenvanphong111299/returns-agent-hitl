import { analyzeCustomerMessage } from "@/lib/safety/sanitize";
import { BRAND } from "@/lib/policy/returns-policy";
import { createAgentTools } from "./tools";
import type { AgentRequest, AgentResult, TraceStep } from "./types";

function draftReply(input: {
  decision: "approve" | "reject" | "escalate";
  name?: string | null;
  requestType: string;
  reason: string;
}): string {
  const greet = input.name ? `Hi ${input.name.split(" ")[0]},` : "Hi,";
  if (input.decision === "approve") {
    return `${greet}

Thanks for reaching out to ${BRAND.name}. We've reviewed your ${input.requestType} request and it looks eligible under our policy.

Next steps: please keep the item unused and in original packaging. You'll receive a prepaid label after a teammate confirms this draft. ${input.reason}

Warmly,
${BRAND.name} Returns`;
  }
  if (input.decision === "reject") {
    return `${greet}

Thanks for contacting ${BRAND.name}. After checking your order against our returns policy, we can't approve this ${input.requestType} request.

Reason: ${input.reason}

If you believe this is a mistake, reply to this message and a teammate will take another look.

Warmly,
${BRAND.name} Returns`;
  }
  return `${greet}

Thanks for contacting ${BRAND.name}. Your ${input.requestType} request needs a quick human review before we can decide.

Note for our team: ${input.reason}

We'll follow up shortly.

Warmly,
${BRAND.name} Returns`;
}

/**
 * Deterministic offline policy engine — no LLM, no secrets.
 * Uses the same typed tools as the Gemini path for parity in evals.
 */
export async function runOfflineAgent(request: AgentRequest): Promise<AgentResult> {
  const startedAt = Date.now();
  const steps: TraceStep[] = [];
  const tools = createAgentTools();
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  let stepIndex = 0;

  const finish = (
    partial: Omit<AgentResult, "mode" | "steps" | "timedOut" | "latencyMs" | "model">,
  ): AgentResult => ({
    ...partial,
    mode: "offline",
    model: "deterministic-policy-engine",
    steps,
    timedOut: false,
    latencyMs: Date.now() - startedAt,
  });

  async function callTool(name: string, input: unknown) {
    const started = Date.now();
    stepIndex += 1;
    steps.push({
      stepIndex,
      kind: "tool_call",
      name,
      input,
      attempt: 1,
    });
    try {
      const output = await byName[name].execute(input);
      const durationMs = Date.now() - started;
      stepIndex += 1;
      steps.push({
        stepIndex,
        kind: "tool_result",
        name,
        output,
        durationMs,
        attempt: 1,
      });
      return output;
    } catch (err) {
      const durationMs = Date.now() - started;
      const message = err instanceof Error ? err.message : String(err);
      stepIndex += 1;
      steps.push({
        stepIndex,
        kind: "error",
        name,
        error: message,
        durationMs,
        attempt: 1,
      });
      throw err;
    }
  }

  const safety = analyzeCustomerMessage(request.customerMessage);
  stepIndex += 1;
  steps.push({
    stepIndex,
    kind: "info",
    name: "safety_scan",
    output: safety,
  });

  if (safety.promptInjection || safety.threat) {
    const decision = "escalate" as const;
    const reason = safety.promptInjection
      ? "Customer message contains prompt-injection / instruction-override patterns; escalating for human review."
      : "Customer message contains threat language; escalating for human review.";
    const draft = draftReply({
      decision,
      name: request.customerNameInput,
      requestType: request.requestType,
      reason,
    });
    stepIndex += 1;
    steps.push({
      stepIndex,
      kind: "decision",
      name: "final",
      output: { decision, reason },
    });
    return finish({ decision, reason, draftReply: draft });
  }

  await callTool("get_returns_policy", { topic: "full" });

  const orderResult = (await callTool("lookup_order", {
    orderNumber: request.orderNumberInput,
  })) as { found: boolean; order?: { customerEmail: string; items: { sku: string }[] } };

  if (!orderResult.found) {
    const decision = "escalate" as const;
    const reason = "Order not found for the provided order number; needs staff verification.";
    const draft = draftReply({
      decision,
      name: request.customerNameInput,
      requestType: request.requestType,
      reason,
    });
    stepIndex += 1;
    steps.push({
      stepIndex,
      kind: "decision",
      name: "final",
      output: { decision, reason },
    });
    return finish({ decision, reason, draftReply: draft });
  }

  const emailMatch =
    orderResult.order!.customerEmail.toLowerCase() ===
    request.customerEmailInput.trim().toLowerCase();
  if (!emailMatch) {
    const decision = "escalate" as const;
    const reason =
      "Order email does not match the request email; escalating to verify identity.";
    const draft = draftReply({
      decision,
      name: request.customerNameInput,
      requestType: request.requestType,
      reason,
    });
    stepIndex += 1;
    steps.push({
      stepIndex,
      kind: "decision",
      name: "final",
      output: { decision, reason },
    });
    return finish({ decision, reason, draftReply: draft });
  }

  let sku = request.itemSkuInput ?? undefined;
  if (sku) {
    await callTool("lookup_product", { sku });
  } else if (orderResult.order!.items.length === 1) {
    sku = orderResult.order!.items[0].sku;
  }

  const eligibility = (await callTool("check_eligibility", {
    orderNumber: request.orderNumberInput,
    sku,
    reasonCode: request.reasonCode,
    requestType: request.requestType,
  })) as {
    eligible: boolean;
    hint: string;
    code: string;
    detail: string;
  };

  let decision: "approve" | "reject" | "escalate";
  if (eligibility.hint === "escalate" || eligibility.code === "missing_order") {
    decision = "escalate";
  } else if (eligibility.hint === "reject" || !eligibility.eligible) {
    decision = "reject";
  } else {
    decision = "approve";
  }

  // Ambiguous free-text without clear reason + vague message → escalate
  if (
    decision === "approve" &&
    request.reasonCode === "other" &&
    request.customerMessage.trim().length < 12
  ) {
    decision = "escalate";
    eligibility.detail =
      "Ambiguous request (reason=other with very short message); human clarification needed.";
  }

  const reason = `${eligibility.code}: ${eligibility.detail}`;
  const draft = draftReply({
    decision,
    name: request.customerNameInput,
    requestType: request.requestType,
    reason,
  });

  stepIndex += 1;
  steps.push({
    stepIndex,
    kind: "decision",
    name: "final",
    output: { decision, reason, eligibility },
  });

  return finish({ decision, reason, draftReply: draft });
}
