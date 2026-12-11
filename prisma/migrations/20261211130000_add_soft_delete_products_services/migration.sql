-- AlterTable
ALTER TABLE "Product" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "BookableService" ADD COLUMN "deletedAt" TIMESTAMP(3);
