import { NextResponse } from "next/server";
import { getCase } from "@/lib/cases/service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const c = await getCase(id);
  if (!c) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({
    case: {
      ...c,
      traces: c.traces.map((t) => ({
        id: t.id,
        stepIndex: t.stepIndex,
        kind: t.kind,
        name: t.name,
        input: t.inputJson ? JSON.parse(t.inputJson) : null,
        output: t.outputJson ? JSON.parse(t.outputJson) : null,
        error: t.error,
        durationMs: t.durationMs,
        attempt: t.attempt,
        createdAt: t.createdAt,
      })),
    },
  });
}
