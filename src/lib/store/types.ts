export type StoreOrderStatus =
  | "pending"
  | "fulfilled"
  | "delivered"
  | "cancelled"
  | "refunded"
  | "return_in_progress"
  | "partially_returned"
  | "exchanged";

export interface StoreProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  priceCents: number;
  finalSale: boolean;
  description: string;
}

export interface StoreOrderItem {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitCents: number;
  lineStatus: string;
  finalSale: boolean;
}

export interface StoreOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerEmail: string;
  customerName: string;
  status: StoreOrderStatus | string;
  placedAt: Date;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  totalCents: number;
  currency: string;
  items: StoreOrderItem[];
}

export interface StoreMutationResult {
  ok: boolean;
  mutationId: string;
  message: string;
  newStatus?: string;
}

/**
 * Store write surface used after human approval.
 * Implementations must be idempotent on mutationId.
 */
export interface StoreApi {
  getOrderByNumber(orderNumber: string): Promise<StoreOrder | null>;
  getProductBySku(sku: string): Promise<StoreProduct | null>;
  applyReturnApproved(input: {
    orderNumber: string;
    sku?: string | null;
    mutationId: string;
    decision: "approve" | "reject";
    requestType: "return" | "exchange";
  }): Promise<StoreMutationResult>;
}
