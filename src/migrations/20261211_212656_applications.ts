import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_applications_employment" AS ENUM('employed', 'civilServant', 'selfEmployed', 'retired', 'apprentice', 'student', 'unemployed', 'other');
  CREATE TYPE "public"."enum_applications_status" AS ENUM('invited', 'submitted', 'shortlisted', 'accepted', 'rejected', 'withdrawn');
  CREATE TYPE "public"."enum_applications_marketing_type" AS ENUM('rent', 'sale');
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'incomeProof' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'creditReport' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'rentClearance' BEFORE 'other';
  ALTER TYPE "public"."enum_documents_type" ADD VALUE 'financingProof' BEFORE 'other';
  CREATE TABLE "applications" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"listing_id" integer NOT NULL,
  	"contact_id" integer NOT NULL,
  	"lead_id" integer,
  	"adults" numeric,
  	"children" numeric,
  	"move_in_date" timestamp(3) with time zone,
  	"employment" "enum_applications_employment",
  	"employer" varchar,
  	"employed_since" timestamp(3) with time zone,
  	"net_income" numeric,
  	"probation" boolean,
  	"pets" boolean,
  	"pets_details" varchar,
  	"smoker" boolean,
  	"current_landlord" varchar,
  	"rent_arrears" boolean,
  	"insolvency" boolean,
  	"equity" numeric,
  	"financing_confirmed" boolean,
  	"cash_purchase" boolean,
  	"message" varchar,
  	"rent_to_income" numeric,
  	"score_details" jsonb,
  	"notes" varchar,
  	"status" "enum_applications_status" DEFAULT 'invited' NOT NULL,
  	"score" numeric,
  	"marketing_type" "enum_applications_marketing_type",
  	"assigned_to_id" integer,
  	"invited_at" timestamp(3) with time zone,
  	"submitted_at" timestamp(3) with time zone,
  	"decided_at" timestamp(3) with time zone,
  	"decision_sent_at" timestamp(3) with time zone,
  	"consent_given" boolean,
  	"consent_date" timestamp(3) with time zone,
  	"consent_ip" varchar,
  	"token" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "applications_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"documents_id" integer
  );
  
  ALTER TABLE "listings" ADD COLUMN "accept_applications" boolean DEFAULT false;
  ALTER TABLE "_listings_v" ADD COLUMN "version_accept_applications" boolean DEFAULT false;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "applications_id" integer;
  ALTER TABLE "agency_settings" ADD COLUMN "application_retention_months" numeric DEFAULT 6;
  ALTER TABLE "applications" ADD CONSTRAINT "applications_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "applications" ADD CONSTRAINT "applications_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "applications" ADD CONSTRAINT "applications_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "applications" ADD CONSTRAINT "applications_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "applications_rels" ADD CONSTRAINT "applications_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "applications_rels" ADD CONSTRAINT "applications_rels_documents_fk" FOREIGN KEY ("documents_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "applications_listing_idx" ON "applications" USING btree ("listing_id");
  CREATE INDEX "applications_contact_idx" ON "applications" USING btree ("contact_id");
  CREATE INDEX "applications_lead_idx" ON "applications" USING btree ("lead_id");
  CREATE INDEX "applications_status_idx" ON "applications" USING btree ("status");
  CREATE INDEX "applications_score_idx" ON "applications" USING btree ("score");
  CREATE INDEX "applications_assigned_to_idx" ON "applications" USING btree ("assigned_to_id");
  CREATE UNIQUE INDEX "applications_token_idx" ON "applications" USING btree ("token");
  CREATE INDEX "applications_updated_at_idx" ON "applications" USING btree ("updated_at");
  CREATE INDEX "applications_created_at_idx" ON "applications" USING btree ("created_at");
  CREATE INDEX "applications_rels_order_idx" ON "applications_rels" USING btree ("order");
  CREATE INDEX "applications_rels_parent_idx" ON "applications_rels" USING btree ("parent_id");
  CREATE INDEX "applications_rels_path_idx" ON "applications_rels" USING btree ("path");
  CREATE INDEX "applications_rels_documents_id_idx" ON "applications_rels" USING btree ("documents_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_applications_fk" FOREIGN KEY ("applications_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_applications_id_idx" ON "payload_locked_documents_rels" USING btree ("applications_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "applications" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "applications_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "applications" CASCADE;
  DROP TABLE "applications_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_applications_fk";
  
  ALTER TABLE "documents" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_documents_type";
  CREATE TYPE "public"."enum_documents_type" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'other');
  ALTER TABLE "documents" ALTER COLUMN "type" SET DATA TYPE "public"."enum_documents_type" USING "type"::"public"."enum_documents_type";
  DROP INDEX "payload_locked_documents_rels_applications_id_idx";
  ALTER TABLE "listings" DROP COLUMN "accept_applications";
  ALTER TABLE "_listings_v" DROP COLUMN "version_accept_applications";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "applications_id";
  ALTER TABLE "agency_settings" DROP COLUMN "application_retention_months";
  DROP TYPE "public"."enum_applications_employment";
  DROP TYPE "public"."enum_applications_status";
  DROP TYPE "public"."enum_applications_marketing_type";`)
}
