import Link from "next/link";
import { listCases } from "@/lib/cases/service";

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

export const dynamic = "force-dynamic";

export default async function StaffQueuePage() {
  const cases = await listCases();
  const pending = cases.filter((c) => c.status === "pending_review");

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-12">
      <div className="fade-up mb-8">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--dew)]">
          Human-in-the-loop
        </p>
        <h1 className="display text-4xl text-[var(--dew-deep)] md:text-5xl">
          Staff approval queue
        </h1>
        <p className="mt-2 max-w-2xl text-[var(--ink-soft)]">
          Agents never write to the store. Review the decision and draft reply,
          then approve, edit, or reject. {pending.length} awaiting review.
        </p>
      </div>

      <div className="surface overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--line)] bg-white/40 text-[var(--ink-soft)]">
              <tr>
                <th className="px-4 py-3 font-semibold">Case</th>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Agent</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Created</th>
              </tr>
            </thead>
            <tbody>
              {cases.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-[var(--ink-soft)]" colSpan={6}>
                    No cases yet. Submit a return request from the home page.
                  </td>
                </tr>
              ) : (
                cases.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-[var(--line)] last:border-0 hover:bg-white/35"
                  >
                    <td className="px-4 py-3">
                      <Link
                        className="font-semibold text-[var(--dew-deep)] underline-offset-2 hover:underline"
                        href={`/staff/cases/${c.id}`}
                      >
                        {c.caseNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{c.orderNumberInput}</td>
                    <td className="px-4 py-3 capitalize">{c.requestType}</td>
                    <td className="px-4 py-3">
                      <DecisionBadge value={c.agentDecision} />
                    </td>
                    <td className="px-4 py-3">{c.status}</td>
                    <td className="px-4 py-3 text-[var(--ink-soft)]">
                      {new Date(c.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
