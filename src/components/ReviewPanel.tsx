"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function ReviewPanel({
  caseId,
  draftReply,
  status,
}: {
  caseId: string;
  draftReply: string;
  status: string;
}) {
  const router = useRouter();
  const [reply, setReply] = useState(draftReply);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const reviewable = status === "pending_review" || status === "needs_edit";

  function act(action: "approve" | "edit_approve" | "reject") {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/cases/${caseId}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            editedReply: reply,
            staffNote: note || undefined,
            reviewedBy: "demo-staff",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Review failed");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  }

  if (!reviewable) {
    return (
      <div className="surface rounded-2xl p-5">
        <h3 className="display text-2xl">Review complete</h3>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          This case is <strong>{status}</strong>. Store writes only happen after an
          explicit staff approve.
        </p>
      </div>
    );
  }

  return (
    <div className="surface rounded-2xl p-5">
      <h3 className="display text-2xl">Staff review</h3>
      <p className="mt-1 text-sm text-[var(--ink-soft)]">
        Approve as-is, edit the customer reply then approve, or reject. No store
        mutation without your action.
      </p>

      <div className="field mt-4">
        <label htmlFor="reply">Customer reply draft</label>
        <textarea id="reply" value={reply} onChange={(e) => setReply(e.target.value)} />
      </div>
      <div className="field mt-3">
        <label htmlFor="note">Internal note</label>
        <input
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional"
        />
      </div>

      {error ? (
        <p className="mt-3 rounded-lg bg-[#f7eaea] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className="btn btn-primary"
          type="button"
          disabled={pending}
          onClick={() => act("approve")}
        >
          Approve
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          disabled={pending}
          onClick={() => act("edit_approve")}
        >
          Save edit & approve
        </button>
        <button
          className="btn btn-danger"
          type="button"
          disabled={pending}
          onClick={() => act("reject")}
        >
          Reject
        </button>
      </div>
    </div>
  );
}
