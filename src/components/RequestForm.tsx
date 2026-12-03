"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const REASONS = [
  { value: "changed_mind", label: "Changed mind" },
  { value: "wrong_item", label: "Wrong item received" },
  { value: "damaged", label: "Arrived damaged" },
  { value: "defective", label: "Defective" },
  { value: "not_as_described", label: "Not as described" },
  { value: "other", label: "Other" },
] as const;

export function RequestForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    orderNumberInput: "VD-10041",
    customerEmailInput: "aria.chen@example.com",
    customerNameInput: "Aria Chen",
    itemSkuInput: "VD-SERUM-30",
    requestType: "return" as "return" | "exchange",
    reasonCode: "changed_mind",
    customerMessage:
      "I'd like to return the serum — the scent is stronger than I expected. Still sealed.",
  });

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Request failed");
        router.push(`/staff/cases/${data.id}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="surface fade-up-delay rounded-2xl p-6 md:p-8">
      <div className="mb-6">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--dew)]">
          Returns & exchanges
        </p>
        <h2 className="display mt-1 text-3xl text-[var(--ink)]">Start a request</h2>
        <p className="mt-2 text-[var(--ink-soft)]">
          The agent will look up your order and our written policy, then a teammate
          confirms before anything changes in the store.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="field">
          <label htmlFor="order">Order number</label>
          <input
            id="order"
            value={form.orderNumberInput}
            onChange={(e) => update("orderNumberInput", e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="email">Order email</label>
          <input
            id="email"
            type="email"
            value={form.customerEmailInput}
            onChange={(e) => update("customerEmailInput", e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="name">Name</label>
          <input
            id="name"
            value={form.customerNameInput}
            onChange={(e) => update("customerNameInput", e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="sku">Item SKU (optional if single-item order)</label>
          <input
            id="sku"
            value={form.itemSkuInput}
            onChange={(e) => update("itemSkuInput", e.target.value)}
            placeholder="VD-SERUM-30"
          />
        </div>
        <div className="field">
          <label htmlFor="type">Request type</label>
          <select
            id="type"
            value={form.requestType}
            onChange={(e) =>
              update("requestType", e.target.value as "return" | "exchange")
            }
          >
            <option value="return">Return / refund</option>
            <option value="exchange">Exchange</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="reason">Reason</label>
          <select
            id="reason"
            value={form.reasonCode}
            onChange={(e) => update("reasonCode", e.target.value)}
          >
            {REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field md:col-span-2">
          <label htmlFor="message">Message</label>
          <textarea
            id="message"
            value={form.customerMessage}
            onChange={(e) => update("customerMessage", e.target.value)}
            required
          />
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-lg bg-[#f7eaea] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {pending ? "Running agent…" : "Submit for agent review"}
        </button>
        <p className="text-sm text-[var(--ink-soft)]">
          Demo tip: try VD-10044 + final-sale kit, or an unknown order number.
        </p>
      </div>
    </form>
  );
}
