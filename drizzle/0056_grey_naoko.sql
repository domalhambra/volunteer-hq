ALTER TABLE "booking" ADD COLUMN "emails_sent" text;--> statement-breakpoint
ALTER TABLE "follow_up" ADD COLUMN "how" text;--> statement-breakpoint
ALTER TABLE "follow_up" ADD COLUMN "set_on" date;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "priority" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "follow_up_on" date;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "interaction_notes" text;