import { NextResponse } from "next/server";
import { listCases } from "@/lib/cases/service";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") ?? undefined;
  const cases = await listCases(status);
  return NextResponse.json({
    cases: cases.map((c) => ({
      id: c.id,
      caseNumber: c.caseNumber,
      status: c.status,
      requestType: c.requestType,
      reasonCode: c.reasonCode,
      orderNumberInput: c.orderNumberInput,
      customerEmailInput: c.customerEmailInput,
      agentDecision: c.agentDecision,
      agentReason: c.agentReason,
      staffDecision: c.staffDecision,
      storeUpdated: c.storeUpdated,
      createdAt: c.createdAt,
    })),
  });
}
