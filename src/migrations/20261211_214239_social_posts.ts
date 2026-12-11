import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_social_posts_channels" AS ENUM('facebook', 'instagram');
  CREATE TYPE "public"."enum_social_posts_kind" AS ENUM('new', 'priceDrop', 'reserved', 'sold', 'openHouse');
  CREATE TYPE "public"."enum_social_posts_language" AS ENUM('de', 'en');
  CREATE TYPE "public"."enum_social_posts_status" AS ENUM('draft', 'scheduled', 'published', 'failed');
  CREATE TYPE "public"."enum_agency_settings_social_channels" AS ENUM('facebook', 'instagram');
  CREATE TYPE "public"."enum_agency_settings_social_language" AS ENUM('de', 'en');
  ALTER TYPE "public"."enum_media_category" ADD VALUE 'social' BEFORE 'other';
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'socialDraft' BEFORE 'matchProfile';
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'socialPublish' BEFORE 'matchProfile';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'socialDraft' BEFORE 'matchProfile';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'socialPublish' BEFORE 'matchProfile';
  CREATE TABLE "social_posts_channels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_social_posts_channels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "social_posts_results" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"channel" varchar,
  	"ok" boolean,
  	"external_id" varchar,
  	"url" varchar,
  	"error" varchar,
  	"at" timestamp(3) with time zone
  );
  
  CREATE TABLE "social_posts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"listing_id" integer,
  	"kind" "enum_social_posts_kind" DEFAULT 'new',
  	"language" "enum_social_posts_language" DEFAULT 'de',
  	"text" varchar NOT NULL,
  	"image_id" integer,
  	"status" "enum_social_posts_status" DEFAULT 'draft' NOT NULL,
  	"scheduled_at" timestamp(3) with time zone,
  	"published_at" timestamp(3) with time zone,
  	"provider" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "agency_settings_social_channels" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_agency_settings_social_channels",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "social_posts_id" integer;
  ALTER TABLE "agency_settings" ADD COLUMN "social_auto_drafts" boolean DEFAULT true;
  ALTER TABLE "agency_settings" ADD COLUMN "social_language" "enum_agency_settings_social_language" DEFAULT 'de';
  ALTER TABLE "agency_settings" ADD COLUMN "social_hashtags" varchar;
  ALTER TABLE "social_posts_channels" ADD CONSTRAINT "social_posts_channels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "social_posts_results" ADD CONSTRAINT "social_posts_results_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "agency_settings_social_channels" ADD CONSTRAINT "agency_settings_social_channels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."agency_settings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "social_posts_channels_order_idx" ON "social_posts_channels" USING btree ("order");
  CREATE INDEX "social_posts_channels_parent_idx" ON "social_posts_channels" USING btree ("parent_id");
  CREATE INDEX "social_posts_results_order_idx" ON "social_posts_results" USING btree ("_order");
  CREATE INDEX "social_posts_results_parent_id_idx" ON "social_posts_results" USING btree ("_parent_id");
  CREATE INDEX "social_posts_listing_idx" ON "social_posts" USING btree ("listing_id");
  CREATE INDEX "social_posts_image_idx" ON "social_posts" USING btree ("image_id");
  CREATE INDEX "social_posts_status_idx" ON "social_posts" USING btree ("status");
  CREATE INDEX "social_posts_updated_at_idx" ON "social_posts" USING btree ("updated_at");
  CREATE INDEX "social_posts_created_at_idx" ON "social_posts" USING btree ("created_at");
  CREATE INDEX "agency_settings_social_channels_order_idx" ON "agency_settings_social_channels" USING btree ("order");
  CREATE INDEX "agency_settings_social_channels_parent_idx" ON "agency_settings_social_channels" USING btree ("parent_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_social_posts_fk" FOREIGN KEY ("social_posts_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_social_posts_id_idx" ON "payload_locked_documents_rels" USING btree ("social_posts_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "social_posts_channels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "social_posts_results" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "social_posts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "agency_settings_social_channels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "social_posts_channels" CASCADE;
  DROP TABLE "social_posts_results" CASCADE;
  DROP TABLE "social_posts" CASCADE;
  DROP TABLE "agency_settings_social_channels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_social_posts_fk";
  
  ALTER TABLE "media" ALTER COLUMN "category" SET DATA TYPE text;
  ALTER TABLE "media" ALTER COLUMN "category" SET DEFAULT 'photo'::text;
  DROP TYPE "public"."enum_media_category";
  CREATE TYPE "public"."enum_media_category" AS ENUM('photo', 'floorplan', 'map', 'other');
  ALTER TABLE "media" ALTER COLUMN "category" SET DEFAULT 'photo'::"public"."enum_media_category";
  ALTER TABLE "media" ALTER COLUMN "category" SET DATA TYPE "public"."enum_media_category" USING "category"::"public"."enum_media_category";
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_social_posts_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "social_posts_id";
  ALTER TABLE "agency_settings" DROP COLUMN "social_auto_drafts";
  ALTER TABLE "agency_settings" DROP COLUMN "social_language";
  ALTER TABLE "agency_settings" DROP COLUMN "social_hashtags";
  DROP TYPE "public"."enum_social_posts_channels";
  DROP TYPE "public"."enum_social_posts_kind";
  DROP TYPE "public"."enum_social_posts_language";
  DROP TYPE "public"."enum_social_posts_status";
  DROP TYPE "public"."enum_agency_settings_social_channels";
  DROP TYPE "public"."enum_agency_settings_social_language";`)
}
