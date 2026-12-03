/**
 * Optional Shopify Admin API adapter behind StoreApi.
 * Not required to run the demo. Wire SHOPIFY_SHOP + SHOPIFY_ACCESS_TOKEN to use.
 */
import type { StoreApi, StoreMutationResult, StoreOrder, StoreProduct } from "./types";

export function createShopifyStoreAdapter(config: {
  shop: string;
  accessToken: string;
}): StoreApi {
  const base = `https://${config.shop}/admin/api/2024-10`;

  async function shopifyFetch(path: string, init?: RequestInit) {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": config.accessToken,
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Shopify API ${res.status}: ${text.slice(0, 200)}`);
    }
    return res.json();
  }

  return {
    async getOrderByNumber(orderNumber: string): Promise<StoreOrder | null> {
      const data = await shopifyFetch(
        `/orders.json?name=${encodeURIComponent(orderNumber)}&status=any`,
      );
      const order = data.orders?.[0];
      if (!order) return null;
      return {
        id: String(order.id),
        orderNumber: String(order.name).replace("#", ""),
        customerId: String(order.customer?.id ?? "unknown"),
        customerEmail: order.email ?? order.customer?.email ?? "",
        customerName: [order.customer?.first_name, order.customer?.last_name]
          .filter(Boolean)
          .join(" "),
        status: order.financial_status ?? order.fulfillment_status ?? "unknown",
        placedAt: new Date(order.created_at),
        shippedAt: order.fulfilled_at ? new Date(order.fulfilled_at) : null,
        deliveredAt: null,
        totalCents: Math.round(parseFloat(order.total_price) * 100),
        currency: order.currency ?? "USD",
        items: (order.line_items ?? []).map(
          (li: {
            id: number;
            product_id: number;
            sku: string;
            name: string;
            quantity: number;
            price: string;
          }) => ({
            id: String(li.id),
            productId: String(li.product_id),
            sku: li.sku ?? "",
            productName: li.name,
            quantity: li.quantity,
            unitCents: Math.round(parseFloat(li.price) * 100),
            lineStatus: "fulfilled",
            finalSale: false,
          }),
        ),
      };
    },

    async getProductBySku(sku: string): Promise<StoreProduct | null> {
      const data = await shopifyFetch(
        `/products.json?fields=id,title,variants,product_type,body_html`,
      );
      for (const product of data.products ?? []) {
        const variant = (product.variants ?? []).find(
          (v: { sku: string }) => v.sku?.toUpperCase() === sku.toUpperCase(),
        );
        if (variant) {
          return {
            id: String(product.id),
            sku: variant.sku,
            name: product.title,
            category: product.product_type ?? "general",
            priceCents: Math.round(parseFloat(variant.price) * 100),
            finalSale: Boolean(variant.metafields?.final_sale),
            description: String(product.body_html ?? "").slice(0, 500),
          };
        }
      }
      return null;
    },

    async applyReturnApproved(input): Promise<StoreMutationResult> {
      // Intentionally conservative: production would create a Shopify return / refund.
      return {
        ok: false,
        mutationId: input.mutationId,
        message:
          "Shopify adapter is present for interface parity only. Configure a real returns workflow before enabling writes.",
      };
    },
  };
}

export function getConfiguredStoreApi(): StoreApi | null {
  const shop = process.env.SHOPIFY_SHOP;
  const token = process.env.SHOPIFY_ACCESS_TOKEN;
  if (!shop || !token) return null;
  return createShopifyStoreAdapter({ shop, accessToken: token });
}
