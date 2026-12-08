ALTER TABLE "sheet_write" ADD COLUMN "dropped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sheet_write" ADD COLUMN "volunteer_notice" text;--> statement-breakpoint
ALTER TABLE "sheet_write" ADD COLUMN "notice_seen_at" timestamp with time zone;