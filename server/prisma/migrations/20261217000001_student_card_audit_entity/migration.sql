-- Add the STUDENT_CARD AuditEntityType value so card issue/reissue/revoke
-- actions are audit-logged through the existing AuditLog mechanism.

ALTER TYPE "AuditEntityType" ADD VALUE IF NOT EXISTS 'STUDENT_CARD';
