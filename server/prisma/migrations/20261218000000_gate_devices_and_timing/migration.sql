-- QR gate attendance phase 2: gate devices, QR opt-in and daily timing.
-- QR mode is opt-in per school; schools without a GateConfig row keep manual
-- attendance and QR disabled.

CREATE TYPE "GateDeviceStatus" AS ENUM ('ACTIVE', 'DISABLED');

CREATE TABLE "GateConfig" (
  "schoolId" TEXT NOT NULL,
  "qrEnabled" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GateConfig_pkey" PRIMARY KEY ("schoolId"),
  CONSTRAINT "GateConfig_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "GateDevice" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL,
  "keyHint" TEXT NOT NULL,
  "status" "GateDeviceStatus" NOT NULL DEFAULT 'ACTIVE',
  "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "disabledAt" TIMESTAMP(3),
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GateDevice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GateDevice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GateDevice_keyHash_key" ON "GateDevice"("keyHash");
CREATE INDEX "GateDevice_schoolId_status_idx" ON "GateDevice"("schoolId", "status");

-- One gate, one machine: at most one ACTIVE gate device per school. Disabled
-- devices stay as history, and registering a new one requires disabling first.
CREATE UNIQUE INDEX "GateDevice_schoolId_active_key"
  ON "GateDevice"("schoolId")
  WHERE "status" = 'ACTIVE';

CREATE TABLE "GateWeeklyTiming" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "dayOfWeek" INTEGER NOT NULL,
  "isSchoolDay" BOOLEAN NOT NULL DEFAULT true,
  "entryStart" TEXT NOT NULL DEFAULT '07:30',
  "entryEnd" TEXT NOT NULL DEFAULT '09:00',
  "exitStart" TEXT NOT NULL DEFAULT '13:00',
  "exitEnd" TEXT NOT NULL DEFAULT '15:00',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GateWeeklyTiming_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GateWeeklyTiming_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GateWeeklyTiming_schoolId_dayOfWeek_key"
  ON "GateWeeklyTiming"("schoolId", "dayOfWeek");

CREATE TABLE "GateDailyTiming" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "isSchoolDay" BOOLEAN NOT NULL DEFAULT true,
  "entryStart" TEXT NOT NULL,
  "entryEnd" TEXT NOT NULL,
  "exitStart" TEXT NOT NULL,
  "exitEnd" TEXT NOT NULL,
  "note" TEXT,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GateDailyTiming_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GateDailyTiming_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GateDailyTiming_schoolId_date_key"
  ON "GateDailyTiming"("schoolId", "date");
CREATE INDEX "GateDailyTiming_schoolId_date_idx"
  ON "GateDailyTiming"("schoolId", "date");
