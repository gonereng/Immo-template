import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_listings_checklist_skip" ADD VALUE 'voiceNote' BEFORE 'other';
  ALTER TYPE "public"."enum__listings_v_version_checklist_skip" ADD VALUE 'voiceNote' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'voiceNote' BEFORE 'other';
  ALTER TABLE "activities" ADD COLUMN "attachment_id" integer;
  ALTER TABLE "activities" ADD CONSTRAINT "activities_attachment_id_documents_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "activities_attachment_idx" ON "activities" USING btree ("attachment_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "activities" DROP CONSTRAINT "activities_attachment_id_documents_id_fk";
  
  ALTER TABLE "listings_checklist_skip" ALTER COLUMN "value" SET DATA TYPE text;
  DROP TYPE "public"."enum_listings_checklist_skip";
  CREATE TYPE "public"."enum_listings_checklist_skip" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'incomeProof', 'creditReport', 'rentClearance', 'financingProof', 'siteMap', 'livingAreaCalculation', 'buildingPermit', 'encumbranceRegister', 'developmentPlan', 'economicPlan', 'operatingCosts', 'buildingInsurance', 'leaseAgreement', 'other');
  ALTER TABLE "listings_checklist_skip" ALTER COLUMN "value" SET DATA TYPE "public"."enum_listings_checklist_skip" USING "value"::"public"."enum_listings_checklist_skip";
  ALTER TABLE "_listings_v_version_checklist_skip" ALTER COLUMN "value" SET DATA TYPE text;
  DROP TYPE "public"."enum__listings_v_version_checklist_skip";
  CREATE TYPE "public"."enum__listings_v_version_checklist_skip" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'incomeProof', 'creditReport', 'rentClearance', 'financingProof', 'siteMap', 'livingAreaCalculation', 'buildingPermit', 'encumbranceRegister', 'developmentPlan', 'economicPlan', 'operatingCosts', 'buildingInsurance', 'leaseAgreement', 'other');
  ALTER TABLE "_listings_v_version_checklist_skip" ALTER COLUMN "value" SET DATA TYPE "public"."enum__listings_v_version_checklist_skip" USING "value"::"public"."enum__listings_v_version_checklist_skip";
  ALTER TABLE "documents" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_documents_type";
  CREATE TYPE "public"."enum_documents_type" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'incomeProof', 'creditReport', 'rentClearance', 'financingProof', 'siteMap', 'livingAreaCalculation', 'buildingPermit', 'encumbranceRegister', 'developmentPlan', 'economicPlan', 'operatingCosts', 'buildingInsurance', 'leaseAgreement', 'other');
  ALTER TABLE "documents" ALTER COLUMN "type" SET DATA TYPE "public"."enum_documents_type" USING "type"::"public"."enum_documents_type";
  DROP INDEX "activities_attachment_idx";
  ALTER TABLE "activities" DROP COLUMN "attachment_id";`)
}
