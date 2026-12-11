import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_listings_checklist_skip" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'incomeProof', 'creditReport', 'rentClearance', 'financingProof', 'siteMap', 'livingAreaCalculation', 'buildingPermit', 'encumbranceRegister', 'developmentPlan', 'economicPlan', 'operatingCosts', 'buildingInsurance', 'leaseAgreement', 'other');
  CREATE TYPE "public"."enum__listings_v_version_checklist_skip" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'incomeProof', 'creditReport', 'rentClearance', 'financingProof', 'siteMap', 'livingAreaCalculation', 'buildingPermit', 'encumbranceRegister', 'developmentPlan', 'economicPlan', 'operatingCosts', 'buildingInsurance', 'leaseAgreement', 'other');
  CREATE TYPE "public"."enum_kyc_checks_role" AS ENUM('buyer', 'seller', 'tenant', 'landlord');
  CREATE TYPE "public"."enum_kyc_checks_person_type" AS ENUM('natural', 'legal');
  CREATE TYPE "public"."enum_kyc_checks_id_type" AS ENUM('idCard', 'passport', 'residencePermit', 'other');
  CREATE TYPE "public"."enum_kyc_checks_method" AS ENUM('inPerson', 'videoIdent', 'eId', 'notary');
  CREATE TYPE "public"."enum_kyc_checks_risk_level" AS ENUM('low', 'normal', 'high');
  CREATE TYPE "public"."enum_kyc_checks_status" AS ENUM('open', 'complete', 'rejected');
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'siteMap' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'livingAreaCalculation' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'buildingPermit' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'encumbranceRegister' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'developmentPlan' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'economicPlan' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'operatingCosts' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'buildingInsurance' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'leaseAgreement' BEFORE 'other';
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'documentChecklist' BEFORE 'ownerReports';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'documentChecklist' BEFORE 'ownerReports';
  CREATE TABLE "listings_checklist_skip" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_listings_checklist_skip",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_listings_v_version_checklist_skip" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__listings_v_version_checklist_skip",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "kyc_checks_beneficial_owners" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"birth_date" timestamp(3) with time zone,
  	"share" varchar
  );
  
  CREATE TABLE "kyc_checks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"contact_id" integer NOT NULL,
  	"deal_id" integer,
  	"role" "enum_kyc_checks_role",
  	"person_type" "enum_kyc_checks_person_type" DEFAULT 'natural',
  	"first_name" varchar,
  	"last_name" varchar,
  	"birth_date" timestamp(3) with time zone,
  	"birth_place" varchar,
  	"nationality" varchar,
  	"address_street" varchar,
  	"address_postal_code" varchar,
  	"address_city" varchar,
  	"address_country" varchar DEFAULT 'DE',
  	"id_type" "enum_kyc_checks_id_type",
  	"id_number" varchar,
  	"id_authority" varchar,
  	"id_valid_until" timestamp(3) with time zone,
  	"method" "enum_kyc_checks_method",
  	"identified_at" timestamp(3) with time zone,
  	"identified_by_id" integer,
  	"company_name" varchar,
  	"legal_form" varchar,
  	"register_number" varchar,
  	"transparency_register_checked" boolean,
  	"sanctions_checked" boolean,
  	"pep" boolean,
  	"pep_details" varchar,
  	"risk_level" "enum_kyc_checks_risk_level",
  	"source_of_funds" varchar,
  	"notes" varchar,
  	"suspicious" boolean,
  	"reported_to_fiu_at" timestamp(3) with time zone,
  	"status" "enum_kyc_checks_status" DEFAULT 'open',
  	"missing" varchar,
  	"completed_at" timestamp(3) with time zone,
  	"retain_until" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "kyc_checks_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"documents_id" integer
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "kyc_checks_id" integer;
  ALTER TABLE "agency_settings" ADD COLUMN "aml_enforce" boolean DEFAULT true;
  ALTER TABLE "agency_settings" ADD COLUMN "checklist_reminders" boolean DEFAULT true;
  ALTER TABLE "listings_checklist_skip" ADD CONSTRAINT "listings_checklist_skip_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_listings_v_version_checklist_skip" ADD CONSTRAINT "_listings_v_version_checklist_skip_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_listings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "kyc_checks_beneficial_owners" ADD CONSTRAINT "kyc_checks_beneficial_owners_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."kyc_checks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "kyc_checks" ADD CONSTRAINT "kyc_checks_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "kyc_checks" ADD CONSTRAINT "kyc_checks_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "kyc_checks" ADD CONSTRAINT "kyc_checks_identified_by_id_users_id_fk" FOREIGN KEY ("identified_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "kyc_checks_rels" ADD CONSTRAINT "kyc_checks_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."kyc_checks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "kyc_checks_rels" ADD CONSTRAINT "kyc_checks_rels_documents_fk" FOREIGN KEY ("documents_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "listings_checklist_skip_order_idx" ON "listings_checklist_skip" USING btree ("order");
  CREATE INDEX "listings_checklist_skip_parent_idx" ON "listings_checklist_skip" USING btree ("parent_id");
  CREATE INDEX "_listings_v_version_checklist_skip_order_idx" ON "_listings_v_version_checklist_skip" USING btree ("order");
  CREATE INDEX "_listings_v_version_checklist_skip_parent_idx" ON "_listings_v_version_checklist_skip" USING btree ("parent_id");
  CREATE INDEX "kyc_checks_beneficial_owners_order_idx" ON "kyc_checks_beneficial_owners" USING btree ("_order");
  CREATE INDEX "kyc_checks_beneficial_owners_parent_id_idx" ON "kyc_checks_beneficial_owners" USING btree ("_parent_id");
  CREATE INDEX "kyc_checks_contact_idx" ON "kyc_checks" USING btree ("contact_id");
  CREATE INDEX "kyc_checks_deal_idx" ON "kyc_checks" USING btree ("deal_id");
  CREATE INDEX "kyc_checks_identified_by_idx" ON "kyc_checks" USING btree ("identified_by_id");
  CREATE INDEX "kyc_checks_updated_at_idx" ON "kyc_checks" USING btree ("updated_at");
  CREATE INDEX "kyc_checks_created_at_idx" ON "kyc_checks" USING btree ("created_at");
  CREATE INDEX "kyc_checks_rels_order_idx" ON "kyc_checks_rels" USING btree ("order");
  CREATE INDEX "kyc_checks_rels_parent_idx" ON "kyc_checks_rels" USING btree ("parent_id");
  CREATE INDEX "kyc_checks_rels_path_idx" ON "kyc_checks_rels" USING btree ("path");
  CREATE INDEX "kyc_checks_rels_documents_id_idx" ON "kyc_checks_rels" USING btree ("documents_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_kyc_checks_fk" FOREIGN KEY ("kyc_checks_id") REFERENCES "public"."kyc_checks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_kyc_checks_id_idx" ON "payload_locked_documents_rels" USING btree ("kyc_checks_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "listings_checklist_skip" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_listings_v_version_checklist_skip" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "kyc_checks_beneficial_owners" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "kyc_checks" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "kyc_checks_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "listings_checklist_skip" CASCADE;
  DROP TABLE "_listings_v_version_checklist_skip" CASCADE;
  DROP TABLE "kyc_checks_beneficial_owners" CASCADE;
  DROP TABLE "kyc_checks" CASCADE;
  DROP TABLE "kyc_checks_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_kyc_checks_fk";
  
  ALTER TABLE "documents" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_documents_type";
  CREATE TYPE "public"."enum_documents_type" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'incomeProof', 'creditReport', 'rentClearance', 'financingProof', 'other');
  ALTER TABLE "documents" ALTER COLUMN "type" SET DATA TYPE "public"."enum_documents_type" USING "type"::"public"."enum_documents_type";
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'socialDraft', 'socialPublish', 'newsletterBatch', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'signatureExpiry', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'socialDraft', 'socialPublish', 'newsletterBatch', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'signatureExpiry', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_kyc_checks_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "kyc_checks_id";
  ALTER TABLE "agency_settings" DROP COLUMN "aml_enforce";
  ALTER TABLE "agency_settings" DROP COLUMN "checklist_reminders";
  DROP TYPE "public"."enum_listings_checklist_skip";
  DROP TYPE "public"."enum__listings_v_version_checklist_skip";
  DROP TYPE "public"."enum_kyc_checks_role";
  DROP TYPE "public"."enum_kyc_checks_person_type";
  DROP TYPE "public"."enum_kyc_checks_id_type";
  DROP TYPE "public"."enum_kyc_checks_method";
  DROP TYPE "public"."enum_kyc_checks_risk_level";
  DROP TYPE "public"."enum_kyc_checks_status";`)
}
