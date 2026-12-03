import Link from "next/link";
import { notFound } from "next/navigation";
import { getCase } from "@/lib/cases/service";
import { ReviewPanel } from "@/components/ReviewPanel";

export const dynamic = "force-dynamic";

function DecisionBadge({ value }: { value?: string | null }) {
  if (!value) return <span className="badge">—</span>;
  const cls =
    value === "approve"
      ? "badge badge-approve"
      : value === "reject"
        ? "badge badge-reject"
        : "badge badge-escalate";
  return <span className={cls}>{value}</span>;
}

export default async function CaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) notFound();

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-12">
      <Link
        href="/staff"
        className="text-sm font-semibold text-[var(--dew)] hover:underline"
      >
        ← Back to queue
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--dew)]">
            Case trace
          </p>
          <h1 className="display text-4xl text-[var(--dew-deep)]">{c.caseNumber}</h1>
          <p className="mt-1 text-[var(--ink-soft)]">
            {c.orderNumberInput} · {c.customerEmailInput} · {c.requestType} /{" "}
            {c.reasonCode}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DecisionBadge value={c.agentDecision} />
          <span className="badge">{c.status}</span>
          {c.storeUpdated ? <span className="badge badge-approve">store updated</span> : null}
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="space-y-4">
          <div className="surface rounded-2xl p-5">
            <h2 className="display text-2xl">Customer message</h2>
            <p className="mt-3 whitespace-pre-wrap text-[var(--ink)]">{c.customerMessage}</p>
          </div>

          <div className="surface rounded-2xl p-5">
            <h2 className="display text-2xl">Agent decision</h2>
            <p className="mt-2 text-sm text-[var(--ink-soft)]">{c.agentReason}</p>
            <pre className="mt-4 overflow-x-auto rounded-xl bg-[rgba(22,49,46,0.05)] p-4 text-sm whitespace-pre-wrap">
              {c.finalReply ?? c.draftReply}
            </pre>
          </div>

          <ReviewPanel
            caseId={c.id}
            draftReply={c.finalReply ?? c.draftReply ?? ""}
            status={c.status}
          />
        </section>

        <section className="surface rounded-2xl p-5">
          <h2 className="display text-2xl">Execution trace</h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Every tool call, input/output, timing, and the final decision.
          </p>
          <ol className="mt-5 space-y-3">
            {c.traces.map((t) => (
              <li
                key={t.id}
                className="rounded-xl border border-[var(--line)] bg-white/50 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    #{t.stepIndex} · {t.kind}
                    {t.name ? ` · ${t.name}` : ""}
                  </p>
                  <p className="text-xs text-[var(--ink-soft)]">
                    {t.durationMs != null ? `${t.durationMs} ms` : ""}
                    {t.attempt > 1 ? ` · attempt ${t.attempt}` : ""}
                  </p>
                </div>
                {t.inputJson ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-semibold text-[var(--dew)]">
                      Input
                    </summary>
                    <pre className="mt-1 overflow-x-auto text-xs">
                      {JSON.stringify(JSON.parse(t.inputJson), null, 2)}
                    </pre>
                  </details>
                ) : null}
                {t.outputJson ? (
                  <details className="mt-2" open={t.kind === "decision"}>
                    <summary className="cursor-pointer text-xs font-semibold text-[var(--dew)]">
                      Output
                    </summary>
                    <pre className="mt-1 overflow-x-auto text-xs">
                      {JSON.stringify(JSON.parse(t.outputJson), null, 2)}
                    </pre>
                  </details>
                ) : null}
                {t.error ? (
                  <p className="mt-2 text-xs text-[var(--danger)]">{t.error}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
