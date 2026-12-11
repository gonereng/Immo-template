import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_signature_requests_kind" AS ENUM('buyerAgreement', 'sellerMandate', 'viewingConfirmation', 'reservation', 'custom');
  CREATE TYPE "public"."enum_signature_requests_language" AS ENUM('de', 'en');
  CREATE TYPE "public"."enum_signature_requests_status" AS ENUM('draft', 'sent', 'viewed', 'signed', 'declined', 'expired', 'cancelled');
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'signatureExpiry' BEFORE 'ownerReports';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'signatureExpiry' BEFORE 'ownerReports';
  CREATE TABLE "signature_requests_audit" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"event" varchar NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"ip" varchar,
  	"user_agent" varchar,
  	"note" varchar
  );
  
  CREATE TABLE "signature_requests" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"kind" "enum_signature_requests_kind" DEFAULT 'buyerAgreement' NOT NULL,
  	"language" "enum_signature_requests_language" DEFAULT 'de' NOT NULL,
  	"contact_id" integer NOT NULL,
  	"listing_id" integer,
  	"lead_id" integer,
  	"signer_name" varchar NOT NULL,
  	"signer_email" varchar NOT NULL,
  	"body" varchar NOT NULL,
  	"consumer" boolean DEFAULT true,
  	"withdrawal_notice" varchar,
  	"status" "enum_signature_requests_status" DEFAULT 'draft' NOT NULL,
  	"expires_at" timestamp(3) with time zone,
  	"sent_at" timestamp(3) with time zone,
  	"signed_at" timestamp(3) with time zone,
  	"signed_document_id" integer,
  	"agent_id" integer,
  	"signature_typed_name" varchar,
  	"signature_early_start" boolean,
  	"signature_ip" varchar,
  	"signature_user_agent" varchar,
  	"signature_document_hash" varchar,
  	"signature_decline_reason" varchar,
  	"token" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "signature_requests_id" integer;
  ALTER TABLE "signature_requests_audit" ADD CONSTRAINT "signature_requests_audit_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."signature_requests"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_signed_document_id_documents_id_fk" FOREIGN KEY ("signed_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "signature_requests_audit_order_idx" ON "signature_requests_audit" USING btree ("_order");
  CREATE INDEX "signature_requests_audit_parent_id_idx" ON "signature_requests_audit" USING btree ("_parent_id");
  CREATE INDEX "signature_requests_contact_idx" ON "signature_requests" USING btree ("contact_id");
  CREATE INDEX "signature_requests_listing_idx" ON "signature_requests" USING btree ("listing_id");
  CREATE INDEX "signature_requests_lead_idx" ON "signature_requests" USING btree ("lead_id");
  CREATE INDEX "signature_requests_signed_document_idx" ON "signature_requests" USING btree ("signed_document_id");
  CREATE INDEX "signature_requests_agent_idx" ON "signature_requests" USING btree ("agent_id");
  CREATE UNIQUE INDEX "signature_requests_token_idx" ON "signature_requests" USING btree ("token");
  CREATE INDEX "signature_requests_updated_at_idx" ON "signature_requests" USING btree ("updated_at");
  CREATE INDEX "signature_requests_created_at_idx" ON "signature_requests" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_signature_requests_fk" FOREIGN KEY ("signature_requests_id") REFERENCES "public"."signature_requests"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_signature_requests_id_idx" ON "payload_locked_documents_rels" USING btree ("signature_requests_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "signature_requests_audit" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "signature_requests" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "signature_requests_audit" CASCADE;
  DROP TABLE "signature_requests" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_signature_requests_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'socialDraft', 'socialPublish', 'newsletterBatch', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'socialDraft', 'socialPublish', 'newsletterBatch', 'matchProfile', 'sendEmail', 'gdprRetention', 'invoiceOverdue', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_signature_requests_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "signature_requests_id";
  DROP TYPE "public"."enum_signature_requests_kind";
  DROP TYPE "public"."enum_signature_requests_language";
  DROP TYPE "public"."enum_signature_requests_status";`)
}
