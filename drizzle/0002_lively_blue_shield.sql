CREATE TABLE "availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"person_key" text NOT NULL,
	"name" text,
	"week_of" date NOT NULL,
	"mon" boolean,
	"tue" boolean,
	"wed" boolean,
	"thu" boolean,
	"fri" boolean,
	"sat" boolean,
	"sun" boolean,
	"times_they_can_do" text,
	"areas_theyd_go_to" text,
	"asked_on" date,
	"placed_that_week" double precision,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "booking" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"person_key" text NOT NULL,
	"shift_key" text NOT NULL,
	"state" text NOT NULL,
	"signatures" double precision,
	"with_circulator" double precision,
	"in_field_hands" double precision,
	"validated" double precision,
	"retriever" text,
	"deliverer" text,
	"campaign_contact" text,
	"notes" text,
	"wants_to_petition_near" text
);
--> statement-breakpoint
CREATE TABLE "event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"date" date NOT NULL,
	"event" text,
	"address" text,
	"start_time" text,
	"end_time" text,
	"est_crowd" double precision,
	"est_dc_residents" double precision,
	"whos_going" text,
	"status" text,
	"notes" text,
	"shifts_placed" double precision,
	"confidential" boolean,
	"bookable" boolean NOT NULL,
	"private" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "handoff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"person_key" text NOT NULL,
	"date" date NOT NULL,
	"what_happened" text,
	"volunteer" text,
	"handed_by_or_to" text,
	"sheets" double precision,
	"signatures" double precision,
	"where_text" text,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "import_row" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"tab" text NOT NULL,
	"row_number" integer NOT NULL,
	"cells" jsonb NOT NULL,
	"target_table" text,
	"target_key" text
);
--> statement-breakpoint
CREATE TABLE "import_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean NOT NULL,
	"error_kind" text,
	"counts" jsonb
);
--> statement-breakpoint
CREATE TABLE "place" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"name" text,
	"area" text,
	"quadrant" text,
	"days" text,
	"people_wanted" double precision
);
--> statement-breakpoint
CREATE TABLE "priority" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"week_of" date NOT NULL,
	"place_or_event_1" text,
	"place_or_event_2" text,
	"place_or_event_3" text,
	"place_or_event_4" text,
	"place_or_event_1_key" text,
	"place_or_event_2_key" text,
	"place_or_event_3_key" text,
	"place_or_event_4_key" text,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "problem" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"tab" text NOT NULL,
	"row_number" integer NOT NULL,
	"kind" text NOT NULL,
	"column_name" text
);
--> statement-breakpoint
CREATE TABLE "sheet_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"person_key" text NOT NULL,
	"date_asked" date,
	"volunteer" text,
	"home_address" text,
	"home_quadrant" text,
	"zip" text,
	"sheets_needed" double precision,
	"who_delivers" text,
	"delivered" boolean,
	"notes" text,
	"who_picks_up" text,
	"next_pickup" date,
	"signatures_on_hand" double precision,
	"estimate_as_of" date
);
--> statement-breakpoint
CREATE TABLE "shift" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"place_key" text,
	"event_key" text,
	"date" date NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"spots" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signup_answer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_key" text NOT NULL,
	"source_row" integer NOT NULL,
	"tab" text NOT NULL,
	"person_key" text NOT NULL,
	"name" text,
	"email" text,
	"phone" text,
	"submitted_on" date,
	"came_in_by" text,
	"answers" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "person" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "last_contact" date;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "next_step" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "ankits_category" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "volunteer_prospect" boolean;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "wants_to_petition_near" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "home_quadrant" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "home_address" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "zip" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "dc_resident" boolean;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "ward" double precision;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "list_year" double precision;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "van_id" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "unit" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "drop_off_instructions" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "usual_days" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "usual_times" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "source_tab" text DEFAULT 'People' NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "is_new" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "availability" ADD CONSTRAINT "availability_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handoff" ADD CONSTRAINT "handoff_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_run_id_import_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."import_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_run" ADD CONSTRAINT "import_run_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "place" ADD CONSTRAINT "place_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "priority" ADD CONSTRAINT "priority_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem" ADD CONSTRAINT "problem_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_request" ADD CONSTRAINT "sheet_request_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift" ADD CONSTRAINT "shift_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_answer" ADD CONSTRAINT "signup_answer_org_id_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "availability_org_source_key_idx" ON "availability" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_org_source_key_idx" ON "booking" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "event_org_source_key_idx" ON "event" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "handoff_org_source_key_idx" ON "handoff" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE INDEX "import_row_org_tab_row_idx" ON "import_row" USING btree ("org_id","tab","row_number");--> statement-breakpoint
CREATE INDEX "import_run_org_started_idx" ON "import_run" USING btree ("org_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "place_org_source_key_idx" ON "place" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "priority_org_source_key_idx" ON "priority" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE INDEX "problem_org_idx" ON "problem" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sheet_request_org_source_key_idx" ON "sheet_request" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "shift_org_source_key_idx" ON "shift" USING btree ("org_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "signup_answer_org_source_key_idx" ON "signup_answer" USING btree ("org_id","source_key");