CREATE TABLE "count_change" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"sheet_id" text,
	"on" date NOT NULL,
	"source" text NOT NULL,
	"with_circulator" double precision DEFAULT 0 NOT NULL,
	"in_field_hands" double precision DEFAULT 0 NOT NULL,
	"validated" double precision DEFAULT 0 NOT NULL,
	"change" double precision
);
--> statement-breakpoint
CREATE TABLE "count_source" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"sheet_id" text,
	"source" text NOT NULL,
	"with_circulator" double precision DEFAULT 0 NOT NULL,
	"in_field_hands" double precision DEFAULT 0 NOT NULL,
	"validated" double precision DEFAULT 0 NOT NULL,
	"as_of" date
);
--> statement-breakpoint
CREATE TABLE "home_setting" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"sheet_id" text,
	"goal" double precision,
	"deadline" date,
	"weekly_goal" double precision,
	"campaign_start" date,
	"campaign_end" date,
	"overdue_days" double precision
);
--> statement-breakpoint
ALTER TABLE "goal" ADD COLUMN "weekly_signatures" integer;--> statement-breakpoint
ALTER TABLE "goal" ADD COLUMN "overdue_days" integer;--> statement-breakpoint
ALTER TABLE "count_change" ADD CONSTRAINT "count_change_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "count_source" ADD CONSTRAINT "count_source_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_setting" ADD CONSTRAINT "home_setting_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "count_change_org_source_key_idx" ON "count_change" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "count_source_org_source_key_idx" ON "count_source" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "home_setting_org_source_key_idx" ON "home_setting" USING btree ("org_id","source_key");