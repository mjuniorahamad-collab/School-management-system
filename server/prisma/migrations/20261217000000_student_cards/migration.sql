-- Student ID cards with opaque QR tokens (docs/qr-gate-attendance-plan.md).

CREATE TYPE "StudentCardStatus" AS ENUM ('ACTIVE', 'REVOKED');

CREATE TABLE "StudentCard" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "cardNumber" TEXT NOT NULL,
  "status" "StudentCardStatus" NOT NULL DEFAULT 'ACTIVE',
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentCard_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentCard_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentCard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "StudentCard_token_key" ON "StudentCard"("token");
CREATE UNIQUE INDEX "StudentCard_schoolId_cardNumber_key" ON "StudentCard"("schoolId", "cardNumber");
CREATE INDEX "StudentCard_schoolId_studentId_idx" ON "StudentCard"("schoolId", "studentId");
CREATE INDEX "StudentCard_schoolId_status_idx" ON "StudentCard"("schoolId", "status");

-- At most one ACTIVE card per student. Reissue revokes the old row first, so
-- history stays while the current card stays unique.
CREATE UNIQUE INDEX "StudentCard_schoolId_studentId_active_key"
  ON "StudentCard"("schoolId", "studentId")
  WHERE "status" = 'ACTIVE';
