-- QR gate attendance phase 3: gate scan records.
-- Each scan stores the resolved card/student snapshot and outcome. The raw QR
-- token is never stored.

CREATE TYPE "GateScanDirection" AS ENUM ('ENTRY', 'EXIT', 'NONE');

CREATE TYPE "GateScanResult" AS ENUM (
  'ACCEPTED',
  'DUPLICATE',
  'OUTSIDE_WINDOW',
  'NON_SCHOOL_DAY',
  'UNKNOWN_CARD',
  'REVOKED_CARD',
  'INACTIVE_STUDENT'
);

CREATE TABLE "GateScan" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "studentId" TEXT,
  "cardId" TEXT,
  "cardNumber" TEXT,
  "result" "GateScanResult" NOT NULL,
  "direction" "GateScanDirection" NOT NULL DEFAULT 'NONE',
  "attendanceStatus" "AttendanceStatus",
  "gateDate" DATE NOT NULL,
  "gateTime" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GateScan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GateScan_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GateScan_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "GateDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GateScan_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "GateScan_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "StudentCard"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "GateScan_schoolId_gateDate_idx" ON "GateScan"("schoolId", "gateDate");
CREATE INDEX "GateScan_schoolId_studentId_occurredAt_idx" ON "GateScan"("schoolId", "studentId", "occurredAt");
CREATE INDEX "GateScan_schoolId_deviceId_idx" ON "GateScan"("schoolId", "deviceId");
