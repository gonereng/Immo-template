import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'calendarImport';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'calendarImport';
  CREATE TABLE "calendar_busy" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" integer NOT NULL,
  	"start" timestamp(3) with time zone NOT NULL,
  	"end" timestamp(3) with time zone NOT NULL,
  	"summary" varchar,
  	"source" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "users_external_calendars" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"show_titles" boolean DEFAULT false
  );
  
  ALTER TABLE "viewings" ADD COLUMN "ignore_conflicts" boolean DEFAULT false;
  ALTER TABLE "users" ADD COLUMN "calendar_token" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "calendar_busy_id" integer;
  ALTER TABLE "calendar_busy" ADD CONSTRAINT "calendar_busy_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "users_external_calendars" ADD CONSTRAINT "users_external_calendars_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "calendar_busy_user_idx" ON "calendar_busy" USING btree ("user_id");
  CREATE INDEX "calendar_busy_start_idx" ON "calendar_busy" USING btree ("start");
  CREATE INDEX "calendar_busy_end_idx" ON "calendar_busy" USING btree ("end");
  CREATE INDEX "calendar_busy_updated_at_idx" ON "calendar_busy" USING btree ("updated_at");
  CREATE INDEX "calendar_busy_created_at_idx" ON "calendar_busy" USING btree ("created_at");
  CREATE INDEX "users_external_calendars_order_idx" ON "users_external_calendars" USING btree ("_order");
  CREATE INDEX "users_external_calendars_parent_id_idx" ON "users_external_calendars" USING btree ("_parent_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_calendar_busy_fk" FOREIGN KEY ("calendar_busy_id") REFERENCES "public"."calendar_busy"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_calendar_busy_id_idx" ON "payload_locked_documents_rels" USING btree ("calendar_busy_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "calendar_busy" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "users_external_calendars" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "calendar_busy" CASCADE;
  DROP TABLE "users_external_calendars" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_calendar_busy_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'ownerReports');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'ownerReports');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_calendar_busy_id_idx";
  ALTER TABLE "viewings" DROP COLUMN "ignore_conflicts";
  ALTER TABLE "users" DROP COLUMN "calendar_token";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "calendar_busy_id";`)
}
