ALTER TABLE "booking" ADD COLUMN "booked_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "org" ADD COLUMN "before_shift_words" text;--> statement-breakpoint
ALTER TABLE "org" ADD COLUMN "before_shift_ready" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "org" ADD COLUMN "day_contact_words" text;--> statement-breakpoint
ALTER TABLE "org" ADD COLUMN "day_contact_ready" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "first_seen_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "booking" SET "booked_seen_at" = now() - interval '7 days'
WHERE "source" IN ('organizer', 'signup')
  AND "state" IN ('booked', 'confirmed')
  AND EXISTS (SELECT 1 FROM "shift" s WHERE s."org_id" = "booking"."org_id" AND s."source_key" = "booking"."shift_key" AND s."date" >= current_date)
  AND NOT EXISTS (SELECT 1 FROM "message_sent" m WHERE m."org_id" = "booking"."org_id" AND m."about" = 'booked:' || "booking"."source_key");
