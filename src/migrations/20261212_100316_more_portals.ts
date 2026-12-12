import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_portals_preset" AS ENUM('immowelt', 'kleinanzeigen', 'willhaben', 'regional');
  ALTER TYPE "public"."enum_leads_source" ADD VALUE 'willhaben' BEFORE 'otherPortal';
  ALTER TYPE "public"."enum_leads_source" ADD VALUE 'homegate' BEFORE 'otherPortal';
  ALTER TYPE "public"."enum_leads_source" ADD VALUE 'kyero' BEFORE 'otherPortal';
  ALTER TYPE "public"."enum_leads_source" ADD VALUE 'idealista' BEFORE 'otherPortal';
  ALTER TYPE "public"."enum_portals_type" ADD VALUE 'openimmoFeed';
  ALTER TYPE "public"."enum_portals_type" ADD VALUE 'kyero';
  ALTER TYPE "public"."enum_portals_type" ADD VALUE 'homegateIdx';
  ALTER TYPE "public"."enum_portals_lead_source" ADD VALUE 'willhaben' BEFORE 'otherPortal';
  ALTER TYPE "public"."enum_portals_lead_source" ADD VALUE 'homegate' BEFORE 'otherPortal';
  ALTER TYPE "public"."enum_portals_lead_source" ADD VALUE 'kyero' BEFORE 'otherPortal';
  ALTER TYPE "public"."enum_portals_lead_source" ADD VALUE 'idealista' BEFORE 'otherPortal';
  ALTER TABLE "portals" ADD COLUMN "preset" "enum_portals_preset";
  ALTER TABLE "portals" ADD COLUMN "idx_sender_id" varchar;
  ALTER TABLE "portals" ADD COLUMN "feed_token" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "leads" ALTER COLUMN "source" SET DATA TYPE text;
  ALTER TABLE "leads" ALTER COLUMN "source" SET DEFAULT 'website'::text;
  DROP TYPE "public"."enum_leads_source";
  CREATE TYPE "public"."enum_leads_source" AS ENUM('website', 'immoscout24', 'immowelt', 'kleinanzeigen', 'otherPortal', 'phone', 'email', 'walkIn', 'referral', 'sign', 'other');
  ALTER TABLE "leads" ALTER COLUMN "source" SET DEFAULT 'website'::"public"."enum_leads_source";
  ALTER TABLE "leads" ALTER COLUMN "source" SET DATA TYPE "public"."enum_leads_source" USING "source"::"public"."enum_leads_source";
  ALTER TABLE "portals" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_portals_type";
  CREATE TYPE "public"."enum_portals_type" AS ENUM('openimmo', 'immoscout24');
  ALTER TABLE "portals" ALTER COLUMN "type" SET DATA TYPE "public"."enum_portals_type" USING "type"::"public"."enum_portals_type";
  ALTER TABLE "portals" ALTER COLUMN "lead_source" SET DATA TYPE text;
  DROP TYPE "public"."enum_portals_lead_source";
  CREATE TYPE "public"."enum_portals_lead_source" AS ENUM('immoscout24', 'immowelt', 'kleinanzeigen', 'otherPortal');
  ALTER TABLE "portals" ALTER COLUMN "lead_source" SET DATA TYPE "public"."enum_portals_lead_source" USING "lead_source"::"public"."enum_portals_lead_source";
  ALTER TABLE "portals" DROP COLUMN "preset";
  ALTER TABLE "portals" DROP COLUMN "idx_sender_id";
  ALTER TABLE "portals" DROP COLUMN "feed_token";
  DROP TYPE "public"."enum_portals_preset";`)
}
