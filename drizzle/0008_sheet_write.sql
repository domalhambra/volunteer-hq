CREATE TABLE "sheet_write" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"tab" text NOT NULL,
	"sheet_id" text NOT NULL,
	"kind" text NOT NULL,
	"cells" jsonb NOT NULL,
	"expect" jsonb,
	"record_key" text NOT NULL,
	"record" jsonb,
	"tries" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone NOT NULL,
	"next_try_at" timestamp with time zone,
	"written_at" timestamp with time zone,
	"given_up_at" timestamp with time zone,
	"held_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "import_run" ADD COLUMN "columns" jsonb;--> statement-breakpoint
ALTER TABLE "sheet_write" ADD CONSTRAINT "sheet_write_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sheet_write_org_idx" ON "sheet_write" USING btree ("org_id","written_at");