CREATE TABLE "priority_star" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"place" text NOT NULL,
	"place_key" text NOT NULL,
	"date" date NOT NULL,
	"row_number" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "priority" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "place" ADD COLUMN "priority" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "priority_star" ADD CONSTRAINT "priority_star_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "priority_star_org_date_idx" ON "priority_star" USING btree ("org_id","date");