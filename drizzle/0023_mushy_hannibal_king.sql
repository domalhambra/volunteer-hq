ALTER TABLE "person" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "reviewed_by" text;--> statement-breakpoint
-- Everyone on People when this ships counts as reviewed, so nobody who books today is held.
UPDATE "person" SET "reviewed_at" = now(), "reviewed_by" = 'before review existed' WHERE "reviewed_at" IS NULL;
