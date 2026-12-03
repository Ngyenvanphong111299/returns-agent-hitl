# Documented failure trace and fix

## Failure

**Eval case:** `out_of_window_damaged_far_22`  
**Date found:** 2026-03-26 (during offline eval authoring)  
**Mode:** `offline` / deterministic policy engine  

### Expected

`reject` — order `VD-10043` was delivered ~42 days ago, outside the 30-day window. A late “damaged” claim should not auto-approve.

### Actual (before fix)

`approve` — `check_eligibility` treated damaged/defective reasons as eligible for up to **window + 15 days**, so day 42 still returned `damaged_in_window` → approve.

### Trace excerpt (simplified)

```text
1. info · safety_scan → clean
2. tool_call · get_returns_policy
3. tool_result · get_returns_policy → windowDays=30
4. tool_call · lookup_order { orderNumber: "VD-10043" }
5. tool_result · found, deliveredAt ~42d ago
6. tool_call · check_eligibility { reasonCode: "damaged" }
7. tool_result · { eligible: true, hint: "approve_return", code: "damaged_in_window", ageDays: 42 }
8. decision · approve   ❌ expected reject
```

## Root cause

An undocumented grace period (`windowDays + 15`) in `check_eligibility` disagreed with the written policy (`RETURNS_POLICY.damaged.autoApproveWithinWindow` only inside the window).

## Fix

Removed the +15 day auto-approve path. Damaged/defective requests now follow the same window gate as other reasons: inside window → approve path; outside window → `out_of_window` / reject.

## Verification

Re-ran `npm run eval:offline` after the fix: case `out_of_window_damaged_far_22` returns `reject`; suite accuracy reported in README.
