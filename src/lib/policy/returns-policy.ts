/**
 * Veyra Dewlight — written returns & exchange policy (sandbox brand).
 * Used by both the offline policy engine and LLM tool lookups.
 */

export const BRAND = {
  name: "Veyra Dewlight",
  tagline: "Skin that remembers the light",
  supportEmail: "returns@veyradewlight.example",
} as const;

export const RETURNS_POLICY = {
  version: "2025.1",
  windowDays: 30,
  currency: "USD",
  eligibleStatuses: ["fulfilled", "delivered", "partially_returned"] as const,
  ineligibleStatuses: ["cancelled", "refunded", "return_in_progress"] as const,
  finalSale: {
    allowed: false,
    note: "Final-sale items (marked on the product) cannot be returned or exchanged.",
  },
  damaged: {
    requiresPhotoClaim: true,
    autoApproveWithinWindow: true,
    note: "Damaged or defective items may be approved for refund or replacement when the request is within the return window.",
  },
  unusedCondition: {
    required: true,
    note: "Items must be unused, unopened where sealed, and in original packaging unless damaged/defective.",
  },
  exchanges: {
    allowed: true,
    sameSkuOnly: false,
    note: "Exchanges are allowed for a different size/scent within the same product family when in stock.",
  },
  refunds: {
    method: "original_payment",
    processingDays: "5–10 business days after warehouse receipt",
  },
  escalationTriggers: [
    "missing_order",
    "ambiguous_item",
    "policy_edge_case",
    "suspected_abuse",
    "high_value_over_threshold",
  ] as const,
  highValueThresholdCents: 15000,
  abuseSignals: [
    "threat",
    "profanity_heavy",
    "prompt_injection",
    "repeated_same_order",
  ] as const,
  customerFacingSummary: `
Veyra Dewlight Returns & Exchanges (Policy ${"2025.1"})

1. Window: 30 days from delivery date (or ship date if delivery is unknown).
2. Condition: unused and in original packaging, except damaged/defective items.
3. Final sale: items marked final sale are not eligible for return or exchange.
4. Damaged/defective: eligible for refund or replacement within the window; staff may request photos.
5. Exchanges: allowed for alternate size/scent in the same product family when inventory allows.
6. Refunds: issued to the original payment method after the warehouse receives the return.
7. Identity: requests must match the order email and order number on file.
8. Escalation: missing orders, ambiguous items, high-value orders, or suspected abuse are reviewed by staff.
`.trim(),
} as const;

export type PolicyDecisionHint =
  | "approve_return"
  | "approve_exchange"
  | "reject"
  | "escalate";

export function daysBetween(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

export function anchorDate(order: {
  deliveredAt: Date | null;
  shippedAt: Date | null;
  placedAt: Date;
}): Date {
  return order.deliveredAt ?? order.shippedAt ?? order.placedAt;
}
