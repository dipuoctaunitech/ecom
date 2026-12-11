import { prisma } from "@/lib/prisma"

/**
 * Deletes products the caller is already authorised to remove.
 * Never-ordered products are deleted outright. Ordered products are archived
 * (hidden + deletedAt) because a hard delete would cascade into buyers'
 * order history.
 */
export async function removeProducts(
  productIds: string[],
  scope: { sellerId?: string } = {}
): Promise<{ removedIds: string[] }> {
  const products = await prisma.product.findMany({
    where: {
      id: { in: productIds },
      deletedAt: null,
      ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
    },
    select: { id: true, _count: { select: { orderItems: true } } },
  })

  const hardDeleteIds = products
    .filter((p) => p._count.orderItems === 0)
    .map((p) => p.id)
  const archiveIds = products
    .filter((p) => p._count.orderItems > 0)
    .map((p) => p.id)

  await prisma.$transaction([
    prisma.product.deleteMany({
      where: { id: { in: hardDeleteIds }, orderItems: { none: {} } },
    }),
    prisma.product.updateMany({
      where: { id: { in: archiveIds } },
      data: { isHidden: true, deletedAt: new Date() },
    }),
    prisma.newArrivalEntry.deleteMany({
      where: { productId: { in: archiveIds } },
    }),
  ])

  return { removedIds: products.map((p) => p.id) }
}
