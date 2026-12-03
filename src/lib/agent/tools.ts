import { z } from "zod";
import { mockStoreApi } from "@/lib/store/mock-store";
import {
  RETURNS_POLICY,
  anchorDate,
  daysBetween,
  BRAND,
} from "@/lib/policy/returns-policy";
import type { ToolDefinition } from "./types";

export const LookupOrderInput = z.object({
  orderNumber: z
    .string()
    .min(3)
    .max(40)
    .describe("Customer-provided order number, e.g. VD-10042"),
});

export const LookupProductInput = z.object({
  sku: z.string().min(2).max(40).describe("Product SKU to look up"),
});

export const GetPolicyInput = z.object({
  topic: z
    .enum([
      "full",
      "window",
      "final_sale",
      "damaged",
      "exchange",
      "refund",
      "escalation",
    ])
    .default("full")
    .describe("Which policy section to retrieve"),
});

export const CheckEligibilityInput = z.object({
  orderNumber: z.string().min(3).max(40),
  sku: z.string().min(2).max(40).optional(),
  reasonCode: z.enum([
    "changed_mind",
    "wrong_item",
    "damaged",
    "defective",
    "not_as_described",
    "other",
  ]),
  requestType: z.enum(["return", "exchange"]),
  asOfIso: z
    .string()
    .datetime()
    .optional()
    .describe("Evaluation timestamp ISO; defaults to now"),
});

export const toolSchemas = {
  lookup_order: LookupOrderInput,
  lookup_product: LookupProductInput,
  get_returns_policy: GetPolicyInput,
  check_eligibility: CheckEligibilityInput,
} as const;

export type ToolName = keyof typeof toolSchemas;

function policySection(topic: z.infer<typeof GetPolicyInput>["topic"]) {
  switch (topic) {
    case "window":
      return {
        windowDays: RETURNS_POLICY.windowDays,
        note: `Returns/exchanges must be requested within ${RETURNS_POLICY.windowDays} days of delivery (or ship date if unknown).`,
      };
    case "final_sale":
      return RETURNS_POLICY.finalSale;
    case "damaged":
      return RETURNS_POLICY.damaged;
    case "exchange":
      return RETURNS_POLICY.exchanges;
    case "refund":
      return RETURNS_POLICY.refunds;
    case "escalation":
      return {
        triggers: RETURNS_POLICY.escalationTriggers,
        highValueThresholdCents: RETURNS_POLICY.highValueThresholdCents,
      };
    default:
      return {
        brand: BRAND.name,
        version: RETURNS_POLICY.version,
        summary: RETURNS_POLICY.customerFacingSummary,
        windowDays: RETURNS_POLICY.windowDays,
        finalSale: RETURNS_POLICY.finalSale,
        damaged: RETURNS_POLICY.damaged,
        exchanges: RETURNS_POLICY.exchanges,
        refunds: RETURNS_POLICY.refunds,
      };
  }
}

export function createAgentTools(): ToolDefinition[] {
  return [
    {
      name: "lookup_order",
      description:
        "Look up a sandbox store order by order number. Returns customer, dates, status, and line items.",
      schema: LookupOrderInput,
      execute: async (raw) => {
        const args = LookupOrderInput.parse(raw);
        const order = await mockStoreApi.getOrderByNumber(args.orderNumber);
        if (!order) {
          return { found: false, orderNumber: args.orderNumber };
        }
        return {
          found: true,
          order: {
            orderNumber: order.orderNumber,
            status: order.status,
            customerEmail: order.customerEmail,
            customerName: order.customerName,
            placedAt: order.placedAt.toISOString(),
            shippedAt: order.shippedAt?.toISOString() ?? null,
            deliveredAt: order.deliveredAt?.toISOString() ?? null,
            totalCents: order.totalCents,
            currency: order.currency,
            items: order.items.map((i) => ({
              sku: i.sku,
              name: i.productName,
              quantity: i.quantity,
              unitCents: i.unitCents,
              lineStatus: i.lineStatus,
              finalSale: i.finalSale,
            })),
          },
        };
      },
    },
    {
      name: "lookup_product",
      description: "Look up a product by SKU including final-sale flag.",
      schema: LookupProductInput,
      execute: async (raw) => {
        const args = LookupProductInput.parse(raw);
        const product = await mockStoreApi.getProductBySku(args.sku);
        if (!product) return { found: false, sku: args.sku };
        return { found: true, product };
      },
    },
    {
      name: "get_returns_policy",
      description: "Retrieve the Veyra Dewlight returns/exchange policy (or a section).",
      schema: GetPolicyInput,
      execute: async (raw) => {
        const args = GetPolicyInput.parse(raw);
        return policySection(args.topic);
      },
    },
    {
      name: "check_eligibility",
      description:
        "Deterministically evaluate return/exchange eligibility using order data + written policy.",
      schema: CheckEligibilityInput,
      execute: async (raw) => {
        const args = CheckEligibilityInput.parse(raw);
        const order = await mockStoreApi.getOrderByNumber(args.orderNumber);
        if (!order) {
          return {
            eligible: false,
            hint: "escalate",
            code: "missing_order",
            detail: "Order not found in store.",
          };
        }

        if (
          (RETURNS_POLICY.ineligibleStatuses as readonly string[]).includes(
            order.status,
          )
        ) {
          return {
            eligible: false,
            hint: "reject",
            code: "ineligible_status",
            detail: `Order status ${order.status} is not eligible.`,
          };
        }

        const asOf = args.asOfIso ? new Date(args.asOfIso) : new Date();
        const anchor = anchorDate(order);
        const ageDays = daysBetween(anchor, asOf);
        const inWindow = ageDays <= RETURNS_POLICY.windowDays;

        const item = args.sku
          ? order.items.find((i) => i.sku.toUpperCase() === args.sku!.toUpperCase())
          : order.items.length === 1
            ? order.items[0]
            : undefined;

        if (args.sku && !item) {
          return {
            eligible: false,
            hint: "escalate",
            code: "ambiguous_item",
            detail: `SKU ${args.sku} not on order ${order.orderNumber}.`,
            ageDays,
            inWindow,
          };
        }

        if (!item && order.items.length > 1) {
          return {
            eligible: false,
            hint: "escalate",
            code: "ambiguous_item",
            detail: "Multiple line items; SKU required.",
            ageDays,
            inWindow,
          };
        }

        if (item?.finalSale) {
          return {
            eligible: false,
            hint: "reject",
            code: "final_sale",
            detail: RETURNS_POLICY.finalSale.note,
            ageDays,
            inWindow,
            sku: item.sku,
          };
        }

        if (!inWindow) {
          // Damaged/defective do NOT extend the window (see docs/FAILURE_TRACE.md).
          return {
            eligible: false,
            hint: "reject",
            code: "out_of_window",
            detail: `Request is ${ageDays} days from anchor date; window is ${RETURNS_POLICY.windowDays} days.`,
            ageDays,
            inWindow,
          };
        }

        if (order.totalCents >= RETURNS_POLICY.highValueThresholdCents) {
          return {
            eligible: true,
            hint: "escalate",
            code: "high_value",
            detail: "Order exceeds high-value threshold; human review required.",
            ageDays,
            inWindow,
            sku: item?.sku,
          };
        }

        if (args.reasonCode === "damaged" || args.reasonCode === "defective") {
          return {
            eligible: true,
            hint: args.requestType === "exchange" ? "approve_exchange" : "approve_return",
            code: "damaged_in_window",
            detail: RETURNS_POLICY.damaged.note,
            ageDays,
            inWindow,
            sku: item?.sku,
          };
        }

        return {
          eligible: true,
          hint:
            args.requestType === "exchange" ? "approve_exchange" : "approve_return",
          code: "in_window",
          detail: "Within return window and not final sale.",
          ageDays,
          inWindow,
          sku: item?.sku,
        };
      },
    },
  ];
}

export function toolsForGemini() {
  return createAgentTools().map((t) => ({
    name: t.name,
    description: t.description,
    parameters: zodToJsonSchemaLite(t.schema),
  }));
}

/** Minimal Zod→JSON Schema for Gemini function declarations */
function zodToJsonSchemaLite(schema: z.ZodTypeAny): Record<string, unknown> {
  if (schema instanceof z.ZodObject) {
    const shape = schema.shape;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [key, value] of Object.entries(shape)) {
      const v = value as z.ZodTypeAny;
      properties[key] = zodToJsonSchemaLite(v);
      if (!(v instanceof z.ZodOptional) && !(v instanceof z.ZodDefault)) {
        required.push(key);
      }
    }
    return {
      type: "object",
      properties,
      required: required.length ? required : undefined,
    };
  }
  if (schema instanceof z.ZodOptional) {
    return zodToJsonSchemaLite(schema._def.innerType);
  }
  if (schema instanceof z.ZodDefault) {
    return zodToJsonSchemaLite(schema._def.innerType);
  }
  if (schema instanceof z.ZodEnum) {
    return { type: "string", enum: schema.options };
  }
  if (schema instanceof z.ZodString) {
    return { type: "string", description: schema.description };
  }
  if (schema instanceof z.ZodNumber) {
    return { type: "number" };
  }
  if (schema instanceof z.ZodBoolean) {
    return { type: "boolean" };
  }
  return { type: "string" };
}
