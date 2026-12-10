-- AlterTable
ALTER TABLE "WorkTask" ADD COLUMN     "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "WorkTask_tenantId_status_scheduledAt_idx" ON "WorkTask"("tenantId", "status", "scheduledAt");

