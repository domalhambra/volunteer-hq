-- A plan or report left on a Shifts row's key by the row's last volunteer is let go (2026-12-07):
-- it moves to a `gone:` key, kept as history, so the row's new volunteer never takes it over.
UPDATE "sheet_plan" AS sp SET "booking_key" = 'gone:' || sp."id"
FROM "booking" AS b
WHERE b."org_id" = sp."org_id" AND b."source_key" = sp."booking_key" AND b."person_key" <> sp."person_key";--> statement-breakpoint
UPDATE "shift_report" AS sr SET "booking_key" = 'gone:' || sr."id"
FROM "booking" AS b
WHERE b."org_id" = sr."org_id" AND b."source_key" = sr."booking_key" AND b."person_key" <> sr."person_key";
