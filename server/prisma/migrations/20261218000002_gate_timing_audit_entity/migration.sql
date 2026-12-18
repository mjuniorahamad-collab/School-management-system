-- Add the GATE_TIMING AuditEntityType value for QR mode, weekly timing and
-- daily timing override audit entries.

ALTER TYPE "AuditEntityType" ADD VALUE IF NOT EXISTS 'GATE_TIMING';
