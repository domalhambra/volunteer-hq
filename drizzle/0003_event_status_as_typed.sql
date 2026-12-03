ALTER TABLE "place" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
-- event.status was always a text column; the Shifts status words were a type in code only. It now holds the Status cell as typed.
COMMENT ON COLUMN "event"."status" IS 'The Events Status cell as typed: Going, Maybe, or anything else.';
