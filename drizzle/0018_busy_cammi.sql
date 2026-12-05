CREATE TABLE "run_suggestion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"by" text NOT NULL,
	"person_key" text,
	"name" text,
	"phone" text,
	"note" text,
	"created_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sheet_log_open" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"sheet_id" text NOT NULL,
	"row" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sheet_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"booking_key" text NOT NULL,
	"person_key" text NOT NULL,
	"shift_key" text NOT NULL,
	"has" text,
	"sheets" integer,
	"deliver_to" text,
	"want_by" date,
	"pickup_at" text,
	"return_how" text,
	"return_where" text,
	"answered_at" timestamp with time zone NOT NULL,
	"answered_by" text NOT NULL,
	"assigned_at" timestamp with time zone,
	"giver_kind" text,
	"giver" text,
	"giver_day" date,
	"assigned_by" text,
	"stack_id" uuid,
	"collector" text,
	"collect_on" date
);
--> statement-breakpoint
CREATE TABLE "sheet_stack" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"person_key" text NOT NULL,
	"sheet_log_id" text,
	"sheets" integer,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"unlinked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "shift_report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"booking_key" text NOT NULL,
	"person_key" text NOT NULL,
	"shift_key" text NOT NULL,
	"went" text NOT NULL,
	"signatures" integer,
	"sheets" integer,
	"busy" text,
	"go_back" text,
	"note" text,
	"return_how" text,
	"return_where" text,
	"return_who_key" text,
	"return_when" text,
	"places" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"answered_by" text NOT NULL,
	"count_final" integer,
	"count_from" text,
	"w2_skipped" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sheet_run" ALTER COLUMN "runner" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "change" ADD COLUMN "batch" uuid;--> statement-breakpoint
ALTER TABLE "change" ADD COLUMN "sheet_log_kept" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "handoff" ADD COLUMN "runner_key" text;--> statement-breakpoint
ALTER TABLE "org" ADD COLUMN "drop_spots" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "org" ADD COLUMN "print_own" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "org" ADD COLUMN "sync_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sheet_run" ADD COLUMN "taken" integer;--> statement-breakpoint
ALTER TABLE "sheet_run" ADD COLUMN "flag" text;--> statement-breakpoint
ALTER TABLE "run_suggestion" ADD CONSTRAINT "run_suggestion_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_log_open" ADD CONSTRAINT "sheet_log_open_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_plan" ADD CONSTRAINT "sheet_plan_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_stack" ADD CONSTRAINT "sheet_stack_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_report" ADD CONSTRAINT "shift_report_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sheet_log_open_org_sheet_idx" ON "sheet_log_open" USING btree ("org_id","sheet_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sheet_plan_org_booking_idx" ON "sheet_plan" USING btree ("org_id","booking_key");--> statement-breakpoint
CREATE UNIQUE INDEX "sheet_stack_org_log_idx" ON "sheet_stack" USING btree ("org_id","sheet_log_id") WHERE "sheet_stack"."sheet_log_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "shift_report_org_booking_idx" ON "shift_report" USING btree ("org_id","booking_key");