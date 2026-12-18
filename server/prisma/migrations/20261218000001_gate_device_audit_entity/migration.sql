-- Add the GATE_DEVICE AuditEntityType value for gate device register, key
-- rotation and disable audit entries.

ALTER TYPE "AuditEntityType" ADD VALUE IF NOT EXISTS 'GATE_DEVICE';
