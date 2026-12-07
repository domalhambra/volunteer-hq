CREATE TABLE "email_template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"sheet_id" text,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"tone" text NOT NULL,
	"check" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_template" ADD CONSTRAINT "email_template_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_template_org_source_key_idx" ON "email_template" USING btree ("org_id","source_key");