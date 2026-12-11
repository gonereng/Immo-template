import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "listings" ADD COLUMN "closed_at" timestamp(3) with time zone;
  ALTER TABLE "listings" ADD COLUMN "show_as_reference" boolean DEFAULT false;
  ALTER TABLE "listings" ADD COLUMN "reference_show_price" boolean DEFAULT false;
  ALTER TABLE "_listings_v" ADD COLUMN "version_closed_at" timestamp(3) with time zone;
  ALTER TABLE "_listings_v" ADD COLUMN "version_show_as_reference" boolean DEFAULT false;
  ALTER TABLE "_listings_v" ADD COLUMN "version_reference_show_price" boolean DEFAULT false;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "listings" DROP COLUMN "closed_at";
  ALTER TABLE "listings" DROP COLUMN "show_as_reference";
  ALTER TABLE "listings" DROP COLUMN "reference_show_price";
  ALTER TABLE "_listings_v" DROP COLUMN "version_closed_at";
  ALTER TABLE "_listings_v" DROP COLUMN "version_show_as_reference";
  ALTER TABLE "_listings_v" DROP COLUMN "version_reference_show_price";`)
}
