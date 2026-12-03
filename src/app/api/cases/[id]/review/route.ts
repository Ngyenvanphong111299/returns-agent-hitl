import { NextResponse } from "next/server";
import { z } from "zod";
import { reviewCase } from "@/lib/cases/service";

const Body = z.object({
  action: z.enum(["approve", "edit_approve", "reject"]),
  editedReply: z.string().max(8000).optional(),
  staffNote: z.string().max(2000).optional(),
  reviewedBy: z.string().max(120).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const json = await req.json();
    const parsed = Body.parse(json);
    const result = await reviewCase({
      caseId: id,
      ...parsed,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes("not found")
      ? 404
      : message.includes("not reviewable")
        ? 409
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
