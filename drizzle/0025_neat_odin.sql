ALTER TABLE "org" ADD COLUMN "runner_pool" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sheet_run" ADD COLUMN "when_where" text;--> statement-breakpoint
ALTER TABLE "sheet_run" ADD COLUMN "when_where_by" text;--> statement-breakpoint
ALTER TABLE "sheet_run" ADD COLUMN "when_where_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sheet_run" ADD COLUMN "assigned_by" text;--> statement-breakpoint
ALTER TABLE "sheet_run" ADD COLUMN "asked" boolean DEFAULT false NOT NULL;