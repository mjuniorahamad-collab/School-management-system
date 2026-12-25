-- Teachers may view classes, sections, and subjects, but only admins manage
-- school structure. Remove the six over-broad TEACHER grants from ROLE_PERMISSIONS.
-- Idempotent: deleting already-absent grants is a no-op.
DELETE FROM "RolePermission" AS rp
USING "Role" AS r, "Permission" AS p
WHERE rp."roleId" = r."id"
  AND rp."permissionId" = p."id"
  AND r."name" = 'TEACHER'
  AND p."code" IN (
    'classes:create',
    'classes:update',
    'sections:create',
    'sections:update',
    'subjects:create',
    'subjects:update'
  );
