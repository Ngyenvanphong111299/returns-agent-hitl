import { NextResponse } from "next/server";
import { z } from "zod";
import { createAndRunCase } from "@/lib/cases/service";

const Body = z.object({
  orderNumberInput: z.string().min(3).max(40),
  customerEmailInput: z.string().email(),
  customerNameInput: z.string().max(120).optional(),
  itemSkuInput: z.string().max(40).optional(),
  requestType: z.enum(["return", "exchange"]),
  reasonCode: z.enum([
    "changed_mind",
    "wrong_item",
    "damaged",
    "defective",
    "not_as_described",
    "other",
  ]),
  customerMessage: z.string().min(1).max(4000),
});

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = Body.parse(json);
    const result = await createAndRunCase(parsed);
    return NextResponse.json({
      id: result.id,
      caseNumber: result.caseNumber,
      status: result.status,
      agentDecision: result.agentDecision,
      agentReason: result.agentReason,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes("Zod") || message.includes("Invalid") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
