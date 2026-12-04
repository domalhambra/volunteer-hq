ALTER TABLE "availability" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "handoff" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "place" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "priority" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "sheet_request" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "shift" ADD COLUMN "sheet_id" text;--> statement-breakpoint
ALTER TABLE "signup_answer" ADD COLUMN "sheet_id" text;