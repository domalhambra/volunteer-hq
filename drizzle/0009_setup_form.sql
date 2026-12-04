ALTER TABLE "org" ADD COLUMN "setup_form_url" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "setup_on_file" boolean DEFAULT false NOT NULL;