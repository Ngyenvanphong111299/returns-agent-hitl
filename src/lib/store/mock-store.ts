import { prisma } from "@/lib/db";
import type { StoreApi, StoreMutationResult, StoreOrder, StoreProduct } from "./types";

async function loadOrder(orderNumber: string): Promise<StoreOrder | null> {
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: {
      customer: true,
      items: { include: { product: true } },
    },
  });
  if (!order) return null;
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    customerEmail: order.customer.email,
    customerName: order.customer.name,
    status: order.status,
    placedAt: order.placedAt,
    shippedAt: order.shippedAt,
    deliveredAt: order.deliveredAt,
    totalCents: order.totalCents,
    currency: order.currency,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      sku: item.product.sku,
      productName: item.product.name,
      quantity: item.quantity,
      unitCents: item.unitCents,
      lineStatus: item.lineStatus,
      finalSale: item.product.finalSale,
    })),
  };
}

export const mockStoreApi: StoreApi = {
  async getOrderByNumber(orderNumber) {
    return loadOrder(orderNumber.trim().toUpperCase());
  },

  async getProductBySku(sku) {
    const product = await prisma.product.findUnique({
      where: { sku: sku.trim().toUpperCase() },
    });
    if (!product) return null;
    const mapped: StoreProduct = {
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category,
      priceCents: product.priceCents,
      finalSale: product.finalSale,
      description: product.description,
    };
    return mapped;
  },

  async applyReturnApproved(input): Promise<StoreMutationResult> {
    const existing = await prisma.returnCase.findFirst({
      where: { mutationId: input.mutationId },
    });
    if (existing?.storeUpdated) {
      return {
        ok: true,
        mutationId: input.mutationId,
        message: "Idempotent replay: store already updated for this mutationId.",
        newStatus: (
          await prisma.order.findUnique({ where: { orderNumber: input.orderNumber } })
        )?.status,
      };
    }

    const order = await prisma.order.findUnique({
      where: { orderNumber: input.orderNumber.trim().toUpperCase() },
      include: { items: { include: { product: true } } },
    });
    if (!order) {
      return {
        ok: false,
        mutationId: input.mutationId,
        message: "Order not found; no store mutation applied.",
      };
    }

    if (input.decision === "reject") {
      return {
        ok: true,
        mutationId: input.mutationId,
        message: "Rejection recorded; order status unchanged.",
        newStatus: order.status,
      };
    }

    const newStatus =
      input.requestType === "exchange" ? "exchanged" : "return_in_progress";

    await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: { status: newStatus },
      });
      if (input.sku) {
        const item = order.items.find(
          (i) => i.product.sku.toUpperCase() === input.sku!.toUpperCase(),
        );
        if (item) {
          await tx.orderItem.update({
            where: { id: item.id },
            data: {
              lineStatus:
                input.requestType === "exchange" ? "exchange_pending" : "return_pending",
            },
          });
        }
      }
      await tx.returnCase.updateMany({
        where: { mutationId: input.mutationId },
        data: { storeUpdated: true },
      });
    });

    return {
      ok: true,
      mutationId: input.mutationId,
      message: `Order ${order.orderNumber} updated to ${newStatus}.`,
      newStatus,
    };
  },
};
