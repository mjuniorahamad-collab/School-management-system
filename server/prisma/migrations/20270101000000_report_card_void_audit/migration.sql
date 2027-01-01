-- Report Cards: VOID lifecycle state and lifecycle audit rows.
-- Adds the REPORT_CARD audit entity type and records who voided an issued card,
-- when, and why. Additive only: existing rows keep NULL void fields.

ALTER TYPE "AuditEntityType" ADD VALUE IF NOT EXISTS 'REPORT_CARD';

ALTER TABLE "ReportCard"
  ADD COLUMN "voidedAt" TIMESTAMP(3),
  ADD COLUMN "voidedByUserId" TEXT,
  ADD COLUMN "voidReason" TEXT;

ALTER TABLE "ReportCard"
  ADD CONSTRAINT "ReportCard_voidedByUserId_fkey"
  FOREIGN KEY ("voidedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
