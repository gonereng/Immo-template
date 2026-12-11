import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'viewingReminders';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'viewingReminders';
  CREATE TABLE "viewing_slots" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"listing_id" integer NOT NULL,
  	"start" timestamp(3) with time zone NOT NULL,
  	"end" timestamp(3) with time zone,
  	"capacity" numeric DEFAULT 1,
  	"agent_id" integer,
  	"meeting_point" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "listings" ADD COLUMN "online_booking" boolean DEFAULT false;
  ALTER TABLE "_listings_v" ADD COLUMN "version_online_booking" boolean DEFAULT false;
  ALTER TABLE "viewings" ADD COLUMN "slot_id" integer;
  ALTER TABLE "viewings" ADD COLUMN "booked_online" boolean DEFAULT false;
  ALTER TABLE "viewings" ADD COLUMN "reminder_sent_at" timestamp(3) with time zone;
  ALTER TABLE "viewings" ADD COLUMN "cancel_token" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "viewing_slots_id" integer;
  ALTER TABLE "viewing_slots" ADD CONSTRAINT "viewing_slots_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "viewing_slots" ADD CONSTRAINT "viewing_slots_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "viewing_slots_listing_idx" ON "viewing_slots" USING btree ("listing_id");
  CREATE INDEX "viewing_slots_start_idx" ON "viewing_slots" USING btree ("start");
  CREATE INDEX "viewing_slots_agent_idx" ON "viewing_slots" USING btree ("agent_id");
  CREATE INDEX "viewing_slots_updated_at_idx" ON "viewing_slots" USING btree ("updated_at");
  CREATE INDEX "viewing_slots_created_at_idx" ON "viewing_slots" USING btree ("created_at");
  ALTER TABLE "viewings" ADD CONSTRAINT "viewings_slot_id_viewing_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."viewing_slots"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_viewing_slots_fk" FOREIGN KEY ("viewing_slots_id") REFERENCES "public"."viewing_slots"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "viewings_slot_idx" ON "viewings" USING btree ("slot_id");
  CREATE INDEX "viewings_cancel_token_idx" ON "viewings" USING btree ("cancel_token");
  CREATE INDEX "payload_locked_documents_rels_viewing_slots_id_idx" ON "payload_locked_documents_rels" USING btree ("viewing_slots_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "viewing_slots" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "viewing_slots" CASCADE;
  ALTER TABLE "viewings" DROP CONSTRAINT "viewings_slot_id_viewing_slots_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_viewing_slots_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'ownerReports', 'calendarImport');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'ownerReports', 'calendarImport');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "viewings_slot_idx";
  DROP INDEX "viewings_cancel_token_idx";
  DROP INDEX "payload_locked_documents_rels_viewing_slots_id_idx";
  ALTER TABLE "listings" DROP COLUMN "online_booking";
  ALTER TABLE "_listings_v" DROP COLUMN "version_online_booking";
  ALTER TABLE "viewings" DROP COLUMN "slot_id";
  ALTER TABLE "viewings" DROP COLUMN "booked_online";
  ALTER TABLE "viewings" DROP COLUMN "reminder_sent_at";
  ALTER TABLE "viewings" DROP COLUMN "cancel_token";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "viewing_slots_id";`)
}
