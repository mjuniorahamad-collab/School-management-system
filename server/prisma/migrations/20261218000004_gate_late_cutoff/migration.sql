-- QR gate attendance: configurable late cutoff inside the entry window.
-- A scan at or before lateCutoff is PRESENT; after lateCutoff (still inside
-- the entry window) it is LATE. Existing rows keep a 15-minute grace from
-- entryStart, clamped to entryEnd so the cutoff always stays in the window.

ALTER TABLE "GateWeeklyTiming" ADD COLUMN "lateCutoff" TEXT NOT NULL DEFAULT '07:45';
ALTER TABLE "GateDailyTiming" ADD COLUMN "lateCutoff" TEXT NOT NULL DEFAULT '07:45';

UPDATE "GateWeeklyTiming"
SET "lateCutoff" = CASE
  WHEN ("entryStart"::time + interval '15 minutes')::time <= "entryStart"::time
    OR ("entryStart"::time + interval '15 minutes')::time > "entryEnd"::time
    THEN "entryEnd"
  ELSE to_char(("entryStart"::time + interval '15 minutes')::time, 'HH24:MI')
END;

UPDATE "GateDailyTiming"
SET "lateCutoff" = CASE
  WHEN ("entryStart"::time + interval '15 minutes')::time <= "entryStart"::time
    OR ("entryStart"::time + interval '15 minutes')::time > "entryEnd"::time
    THEN "entryEnd"
  ELSE to_char(("entryStart"::time + interval '15 minutes')::time, 'HH24:MI')
END;
