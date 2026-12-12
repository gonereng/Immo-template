import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_leads_ai_summary_temperature" AS ENUM('hot', 'warm', 'cold');
  ALTER TABLE "leads" ADD COLUMN "ai_summary_text" varchar;
  ALTER TABLE "leads" ADD COLUMN "ai_summary_next_steps" varchar;
  ALTER TABLE "leads" ADD COLUMN "ai_summary_temperature" "enum_leads_ai_summary_temperature";
  ALTER TABLE "leads" ADD COLUMN "ai_summary_generated_at" timestamp(3) with time zone;
  ALTER TABLE "leads" ADD COLUMN "ai_summary_provider" varchar;
  ALTER TABLE "agency_settings" ADD COLUMN "ai_personal_data" boolean DEFAULT false;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "leads" DROP COLUMN "ai_summary_text";
  ALTER TABLE "leads" DROP COLUMN "ai_summary_next_steps";
  ALTER TABLE "leads" DROP COLUMN "ai_summary_temperature";
  ALTER TABLE "leads" DROP COLUMN "ai_summary_generated_at";
  ALTER TABLE "leads" DROP COLUMN "ai_summary_provider";
  ALTER TABLE "agency_settings" DROP COLUMN "ai_personal_data";
  DROP TYPE "public"."enum_leads_ai_summary_temperature";`)
}
