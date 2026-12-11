import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_listings_translation_status" AS ENUM('original', 'machine', 'reviewed');
  CREATE TYPE "public"."enum__listings_v_version_translation_status" AS ENUM('original', 'machine', 'reviewed');
  ALTER TABLE "listings_locales" ADD COLUMN "translation_status" "enum_listings_translation_status" DEFAULT 'original';
  ALTER TABLE "_listings_v_locales" ADD COLUMN "version_translation_status" "enum__listings_v_version_translation_status" DEFAULT 'original';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "listings_locales" DROP COLUMN "translation_status";
  ALTER TABLE "_listings_v_locales" DROP COLUMN "version_translation_status";
  DROP TYPE "public"."enum_listings_translation_status";
  DROP TYPE "public"."enum__listings_v_version_translation_status";`)
}
