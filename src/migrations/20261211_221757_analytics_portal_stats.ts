import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'portalStats' BEFORE 'ownerReports';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'portalStats' BEFORE 'ownerReports';
  CREATE TABLE "listings_prices_price_history" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"date" timestamp(3) with time zone NOT NULL,
  	"price" numeric NOT NULL
  );
  
  CREATE TABLE "_listings_v_version_prices_price_history" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"date" timestamp(3) with time zone NOT NULL,
  	"price" numeric NOT NULL,
  	"_uuid" varchar
  );
  
  ALTER TABLE "portals" ADD COLUMN "is24_stats_path" varchar;
  ALTER TABLE "listings_prices_price_history" ADD CONSTRAINT "listings_prices_price_history_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_listings_v_version_prices_price_history" ADD CONSTRAINT "_listings_v_version_prices_price_history_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_listings_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "listings_prices_price_history_order_idx" ON "listings_prices_price_history" USING btree ("_order");
  CREATE INDEX "listings_prices_price_history_parent_id_idx" ON "listings_prices_price_history" USING btree ("_parent_id");
  CREATE INDEX "_listings_v_version_prices_price_history_order_idx" ON "_listings_v_version_prices_price_history" USING btree ("_order");
  CREATE INDEX "_listings_v_version_prices_price_history_parent_id_idx" ON "_listings_v_version_prices_price_history" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "listings_prices_price_history" CASCADE;
  DROP TABLE "_listings_v_version_prices_price_history" CASCADE;
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'socialDraft', 'socialPublish', 'newsletterBatch', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'signatureExpiry', 'documentChecklist', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'socialDraft', 'socialPublish', 'newsletterBatch', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'signatureExpiry', 'documentChecklist', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  ALTER TABLE "portals" DROP COLUMN "is24_stats_path";`)
}
