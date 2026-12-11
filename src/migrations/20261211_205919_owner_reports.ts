import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_listings_owner_report_frequency" AS ENUM('weekly', 'biweekly', 'monthly');
  CREATE TYPE "public"."enum__listings_v_version_owner_report_frequency" AS ENUM('weekly', 'biweekly', 'monthly');
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'ownerReports';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'ownerReports';
  CREATE TABLE "listing_stats" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"listing_id" integer NOT NULL,
  	"day" varchar NOT NULL,
  	"channel" varchar DEFAULT 'website' NOT NULL,
  	"views" numeric DEFAULT 0,
  	"enquiries" numeric DEFAULT 0,
  	"favourites" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "listings" ADD COLUMN "owner_report_enabled" boolean DEFAULT false;
  ALTER TABLE "listings" ADD COLUMN "owner_report_frequency" "enum_listings_owner_report_frequency" DEFAULT 'weekly';
  ALTER TABLE "listings" ADD COLUMN "owner_report_last_sent_at" timestamp(3) with time zone;
  ALTER TABLE "listings" ADD COLUMN "owner_report_include_comments" boolean DEFAULT true;
  ALTER TABLE "_listings_v" ADD COLUMN "version_owner_report_enabled" boolean DEFAULT false;
  ALTER TABLE "_listings_v" ADD COLUMN "version_owner_report_frequency" "enum__listings_v_version_owner_report_frequency" DEFAULT 'weekly';
  ALTER TABLE "_listings_v" ADD COLUMN "version_owner_report_last_sent_at" timestamp(3) with time zone;
  ALTER TABLE "_listings_v" ADD COLUMN "version_owner_report_include_comments" boolean DEFAULT true;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "listing_stats_id" integer;
  ALTER TABLE "listing_stats" ADD CONSTRAINT "listing_stats_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "listing_stats_listing_idx" ON "listing_stats" USING btree ("listing_id");
  CREATE INDEX "listing_stats_day_idx" ON "listing_stats" USING btree ("day");
  CREATE INDEX "listing_stats_updated_at_idx" ON "listing_stats" USING btree ("updated_at");
  CREATE INDEX "listing_stats_created_at_idx" ON "listing_stats" USING btree ("created_at");
  CREATE UNIQUE INDEX "listing_day_channel_idx" ON "listing_stats" USING btree ("listing_id","day","channel");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_listing_stats_fk" FOREIGN KEY ("listing_stats_id") REFERENCES "public"."listing_stats"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_listing_stats_id_idx" ON "payload_locked_documents_rels" USING btree ("listing_stats_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "listing_stats" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "listing_stats" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_listing_stats_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_listing_stats_id_idx";
  ALTER TABLE "listings" DROP COLUMN "owner_report_enabled";
  ALTER TABLE "listings" DROP COLUMN "owner_report_frequency";
  ALTER TABLE "listings" DROP COLUMN "owner_report_last_sent_at";
  ALTER TABLE "listings" DROP COLUMN "owner_report_include_comments";
  ALTER TABLE "_listings_v" DROP COLUMN "version_owner_report_enabled";
  ALTER TABLE "_listings_v" DROP COLUMN "version_owner_report_frequency";
  ALTER TABLE "_listings_v" DROP COLUMN "version_owner_report_last_sent_at";
  ALTER TABLE "_listings_v" DROP COLUMN "version_owner_report_include_comments";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "listing_stats_id";
  DROP TYPE "public"."enum_listings_owner_report_frequency";
  DROP TYPE "public"."enum__listings_v_version_owner_report_frequency";`)
}
