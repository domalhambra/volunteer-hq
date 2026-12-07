CREATE TABLE "sheet_ask" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"person_key" text NOT NULL,
	"count" integer NOT NULL,
	"how" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"booking_key" text,
	"run_id" uuid,
	"stack_id" uuid,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "sheet_ask" ADD CONSTRAINT "sheet_ask_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;