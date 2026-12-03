import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(12, 0, 0, 0);
  return d;
}

async function main() {
  await prisma.agentTrace.deleteMany();
  await prisma.returnCase.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.product.deleteMany();

  const products = await Promise.all([
    prisma.product.create({
      data: {
        id: "prod_serum_01",
        sku: "VD-SERUM-30",
        name: "Dewlight Vitamin C Serum 30ml",
        category: "serum",
        priceCents: 4800,
        finalSale: false,
        description: "Brightening serum with stable vitamin C and dewlight peptides.",
      },
    }),
    prisma.product.create({
      data: {
        id: "prod_mist_01",
        sku: "VD-MIST-100",
        name: "Morning Mist Toner 100ml",
        category: "toner",
        priceCents: 3200,
        finalSale: false,
        description: "Hydrating mist toner for AM routines.",
      },
    }),
    prisma.product.create({
      data: {
        id: "prod_cream_01",
        sku: "VD-CREAM-50",
        name: "Night Recovery Cream 50ml",
        category: "moisturizer",
        priceCents: 5600,
        finalSale: false,
        description: "Ceramide-rich overnight cream.",
      },
    }),
    prisma.product.create({
      data: {
        id: "prod_kit_fs",
        sku: "VD-KIT-FS",
        name: "Travel Mini Kit (Final Sale)",
        category: "kit",
        priceCents: 2900,
        finalSale: true,
        description: "Mini discovery kit — final sale, non-returnable.",
      },
    }),
    prisma.product.create({
      data: {
        id: "prod_oil_01",
        sku: "VD-OIL-20",
        name: "Golden Face Oil 20ml",
        category: "oil",
        priceCents: 6200,
        finalSale: false,
        description: "Lightweight facial oil with evening primrose.",
      },
    }),
    prisma.product.create({
      data: {
        id: "prod_spf_01",
        sku: "VD-SPF-40",
        name: "Dew Sheer SPF 40",
        category: "sunscreen",
        priceCents: 3800,
        finalSale: false,
        description: "Sheer daily SPF with soft-focus finish.",
      },
    }),
    prisma.product.create({
      data: {
        id: "prod_set_hv",
        sku: "VD-SET-LUX",
        name: "Luminous Ritual Set",
        category: "set",
        priceCents: 16800,
        finalSale: false,
        description: "Full ritual set: serum, cream, mist, and oil.",
      },
    }),
  ]);

  const customers = await Promise.all([
    prisma.customer.create({
      data: {
        id: "cust_aria",
        email: "aria.chen@example.com",
        name: "Aria Chen",
      },
    }),
    prisma.customer.create({
      data: {
        id: "cust_jordan",
        email: "jordan.lee@example.com",
        name: "Jordan Lee",
      },
    }),
    prisma.customer.create({
      data: {
        id: "cust_sam",
        email: "sam.okonkwo@example.com",
        name: "Sam Okonkwo",
      },
    }),
    prisma.customer.create({
      data: {
        id: "cust_maya",
        email: "maya.ross@example.com",
        name: "Maya Ross",
      },
    }),
    prisma.customer.create({
      data: {
        id: "cust_noah",
        email: "noah.park@example.com",
        name: "Noah Park",
      },
    }),
  ]);

  type OrderSeed = {
    id: string;
    orderNumber: string;
    customerId: string;
    status: string;
    placedDaysAgo: number;
    shippedDaysAgo: number | null;
    deliveredDaysAgo: number | null;
    items: { productId: string; quantity: number }[];
  };

  const orderSeeds: OrderSeed[] = [
    {
      id: "ord_10041",
      orderNumber: "VD-10041",
      customerId: customers[0].id,
      status: "delivered",
      placedDaysAgo: 12,
      shippedDaysAgo: 11,
      deliveredDaysAgo: 9,
      items: [{ productId: products[0].id, quantity: 1 }],
    },
    {
      id: "ord_10042",
      orderNumber: "VD-10042",
      customerId: customers[1].id,
      status: "delivered",
      placedDaysAgo: 20,
      shippedDaysAgo: 19,
      deliveredDaysAgo: 17,
      items: [
        { productId: products[1].id, quantity: 1 },
        { productId: products[2].id, quantity: 1 },
      ],
    },
    {
      id: "ord_10043",
      orderNumber: "VD-10043",
      customerId: customers[2].id,
      status: "delivered",
      placedDaysAgo: 45,
      shippedDaysAgo: 44,
      deliveredDaysAgo: 42,
      items: [{ productId: products[4].id, quantity: 1 }],
    },
    {
      id: "ord_10044",
      orderNumber: "VD-10044",
      customerId: customers[3].id,
      status: "delivered",
      placedDaysAgo: 8,
      shippedDaysAgo: 7,
      deliveredDaysAgo: 5,
      items: [{ productId: products[3].id, quantity: 1 }],
    },
    {
      id: "ord_10045",
      orderNumber: "VD-10045",
      customerId: customers[4].id,
      status: "delivered",
      placedDaysAgo: 15,
      shippedDaysAgo: 14,
      deliveredDaysAgo: 12,
      items: [{ productId: products[0].id, quantity: 1 }],
    },
    {
      id: "ord_10046",
      orderNumber: "VD-10046",
      customerId: customers[0].id,
      status: "delivered",
      placedDaysAgo: 6,
      shippedDaysAgo: 5,
      deliveredDaysAgo: 3,
      items: [{ productId: products[6].id, quantity: 1 }],
    },
    {
      id: "ord_10047",
      orderNumber: "VD-10047",
      customerId: customers[1].id,
      status: "fulfilled",
      placedDaysAgo: 4,
      shippedDaysAgo: 3,
      deliveredDaysAgo: null,
      items: [{ productId: products[5].id, quantity: 2 }],
    },
    {
      id: "ord_10048",
      orderNumber: "VD-10048",
      customerId: customers[2].id,
      status: "delivered",
      placedDaysAgo: 25,
      shippedDaysAgo: 24,
      deliveredDaysAgo: 22,
      items: [
        { productId: products[0].id, quantity: 1 },
        { productId: products[3].id, quantity: 1 },
      ],
    },
    {
      id: "ord_10049",
      orderNumber: "VD-10049",
      customerId: customers[3].id,
      status: "cancelled",
      placedDaysAgo: 10,
      shippedDaysAgo: null,
      deliveredDaysAgo: null,
      items: [{ productId: products[1].id, quantity: 1 }],
    },
    {
      id: "ord_10050",
      orderNumber: "VD-10050",
      customerId: customers[4].id,
      status: "delivered",
      placedDaysAgo: 18,
      shippedDaysAgo: 17,
      deliveredDaysAgo: 15,
      items: [{ productId: products[2].id, quantity: 1 }],
    },
  ];

  for (const seed of orderSeeds) {
    const lineDefs = seed.items.map((item) => {
      const product = products.find((p) => p.id === item.productId)!;
      return {
        productId: product.id,
        quantity: item.quantity,
        unitCents: product.priceCents,
      };
    });
    const totalCents = lineDefs.reduce(
      (sum, l) => sum + l.unitCents * l.quantity,
      0,
    );
    await prisma.order.create({
      data: {
        id: seed.id,
        orderNumber: seed.orderNumber,
        customerId: seed.customerId,
        status: seed.status,
        placedAt: daysAgo(seed.placedDaysAgo),
        shippedAt:
          seed.shippedDaysAgo === null ? null : daysAgo(seed.shippedDaysAgo),
        deliveredAt:
          seed.deliveredDaysAgo === null ? null : daysAgo(seed.deliveredDaysAgo),
        totalCents,
        items: {
          create: lineDefs,
        },
      },
    });
  }

  console.log(
    `Seeded ${products.length} products, ${customers.length} customers, ${orderSeeds.length} orders.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
