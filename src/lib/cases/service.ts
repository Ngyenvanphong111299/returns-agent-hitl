import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { runReturnsAgent } from "@/lib/agent/run";
import { mockStoreApi } from "@/lib/store/mock-store";
import type { AgentResult } from "@/lib/agent/types";

function nextCaseNumber() {
  const n = Math.floor(Math.random() * 90000) + 10000;
  return `RC-${n}`;
}

export async function createAndRunCase(input: {
  orderNumberInput: string;
  customerEmailInput: string;
  customerNameInput?: string;
  itemSkuInput?: string;
  requestType: "return" | "exchange";
  reasonCode: string;
  customerMessage: string;
}) {
  const order = await mockStoreApi.getOrderByNumber(input.orderNumberInput);
  const caseNumber = nextCaseNumber();

  const created = await prisma.returnCase.create({
    data: {
      caseNumber,
      orderId: order?.id,
      orderNumberInput: input.orderNumberInput.trim().toUpperCase(),
      customerEmailInput: input.customerEmailInput.trim().toLowerCase(),
      customerNameInput: input.customerNameInput?.trim() || null,
      itemSkuInput: input.itemSkuInput?.trim().toUpperCase() || null,
      requestType: input.requestType,
      reasonCode: input.reasonCode,
      customerMessage: input.customerMessage,
      status: "running_agent",
    },
  });

  let result: AgentResult;
  try {
    result = await runReturnsAgent({
      caseId: created.id,
      caseNumber: created.caseNumber,
      orderNumberInput: created.orderNumberInput,
      customerEmailInput: created.customerEmailInput,
      customerNameInput: created.customerNameInput,
      itemSkuInput: created.itemSkuInput,
      requestType: created.requestType as "return" | "exchange",
      reasonCode: created.reasonCode,
      customerMessage: created.customerMessage,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    result = {
      decision: "escalate",
      reason: `Agent failed: ${message}`,
      draftReply:
        "Hi,\n\nThanks for contacting Veyra Dewlight. A teammate will review your request shortly.\n\nWarmly,\nVeyra Dewlight Returns",
      mode: "offline" as const,
      model: "error-fallback",
      steps: [
        {
          stepIndex: 1,
          kind: "error",
          name: "runReturnsAgent",
          error: message,
        },
      ],
      timedOut: false,
      error: message,
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.returnCase.update({
      where: { id: created.id },
      data: {
        status: "pending_review",
        agentDecision: result.decision,
        agentReason: result.reason,
        draftReply: result.draftReply,
        finalReply: result.draftReply,
      },
    });
    for (const step of result.steps) {
      await tx.agentTrace.create({
        data: {
          caseId: created.id,
          stepIndex: step.stepIndex,
          kind: step.kind,
          name: step.name,
          inputJson: step.input !== undefined ? JSON.stringify(step.input) : null,
          outputJson: step.output !== undefined ? JSON.stringify(step.output) : null,
          error: step.error,
          durationMs: step.durationMs,
          attempt: step.attempt ?? 1,
        },
      });
    }
  });

  return prisma.returnCase.findUniqueOrThrow({
    where: { id: created.id },
    include: { traces: { orderBy: { stepIndex: "asc" } }, order: true },
  });
}

export async function listCases(status?: string) {
  return prisma.returnCase.findMany({
    where: status ? { status } : undefined,
    orderBy: { createdAt: "desc" },
    include: {
      order: true,
      traces: { select: { id: true }, take: 1 },
    },
  });
}

export async function getCase(id: string) {
  return prisma.returnCase.findUnique({
    where: { id },
    include: {
      traces: { orderBy: { stepIndex: "asc" } },
      order: { include: { items: { include: { product: true } }, customer: true } },
    },
  });
}

/**
 * Staff HITL review. Store writes happen ONLY here, and are idempotent via mutationId.
 */
export async function reviewCase(input: {
  caseId: string;
  action: "approve" | "edit_approve" | "reject";
  editedReply?: string;
  staffNote?: string;
  reviewedBy?: string;
}) {
  const existing = await prisma.returnCase.findUnique({ where: { id: input.caseId } });
  if (!existing) throw new Error("Case not found");
  if (existing.status !== "pending_review" && existing.status !== "needs_edit") {
    throw new Error(`Case is not reviewable (status=${existing.status})`);
  }

  const mutationId = existing.mutationId ?? `mut_${randomUUID()}`;
  const finalReply =
    input.action === "edit_approve"
      ? (input.editedReply ?? existing.finalReply ?? existing.draftReply)
      : (existing.finalReply ?? existing.draftReply);

  if (input.action === "reject") {
    const updated = await prisma.returnCase.update({
      where: { id: input.caseId },
      data: {
        status: "rejected_by_staff",
        staffDecision: "reject",
        staffNote: input.staffNote,
        reviewedAt: new Date(),
        reviewedBy: input.reviewedBy ?? "staff",
        mutationId,
        finalReply,
      },
      include: { traces: { orderBy: { stepIndex: "asc" } } },
    });
    return { case: updated, store: null };
  }

  // approve or edit_approve — only then may we mutate the store
  const agentSaidApprove = existing.agentDecision === "approve";
  const staffOverridesApprove = true; // staff explicit approve authorizes write
  if (!staffOverridesApprove && !agentSaidApprove) {
    // unreachable guard kept for clarity of "never writes without human approval"
  }

  const storeResult = await mockStoreApi.applyReturnApproved({
    orderNumber: existing.orderNumberInput,
    sku: existing.itemSkuInput,
    mutationId,
    decision: "approve",
    requestType: existing.requestType as "return" | "exchange",
  });

  const updated = await prisma.returnCase.update({
    where: { id: input.caseId },
    data: {
      status: "approved",
      staffDecision: input.action === "edit_approve" ? "edit_approve" : "approve",
      staffNote: input.staffNote,
      reviewedAt: new Date(),
      reviewedBy: input.reviewedBy ?? "staff",
      mutationId,
      finalReply,
      storeUpdated: storeResult.ok,
    },
    include: { traces: { orderBy: { stepIndex: "asc" } } },
  });

  return { case: updated, store: storeResult };
}
