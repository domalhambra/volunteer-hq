ALTER TABLE "sheet_ask" ADD COLUMN "giver_kind" text;--> statement-breakpoint
ALTER TABLE "sheet_ask" ADD COLUMN "giver" text;--> statement-breakpoint
ALTER TABLE "sheet_ask" ADD COLUMN "giver_day" date;--> statement-breakpoint
ALTER TABLE "sheet_ask" ADD COLUMN "assigned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sheet_ask" ADD COLUMN "assigned_by" text;