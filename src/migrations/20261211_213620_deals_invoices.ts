import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_deals_offers_from" AS ENUM('buyer', 'seller');
  CREATE TYPE "public"."enum_deals_offers_status" AS ENUM('open', 'accepted', 'rejected', 'withdrawn');
  CREATE TYPE "public"."enum_deals_status" AS ENUM('negotiation', 'reserved', 'notary', 'signed', 'completed', 'cancelled');
  CREATE TYPE "public"."enum_deals_marketing_type" AS ENUM('sale', 'rent');
  CREATE TYPE "public"."enum_invoices_kind" AS ENUM('invoice', 'cancellation');
  CREATE TYPE "public"."enum_invoices_language" AS ENUM('de', 'en');
  CREATE TYPE "public"."enum_invoices_status" AS ENUM('draft', 'issued', 'partiallyPaid', 'paid', 'overdue', 'cancelled');
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'invoiceOverdue' BEFORE 'ownerReports';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'invoiceOverdue' BEFORE 'ownerReports';
  CREATE TABLE "deals_offers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"amount" numeric NOT NULL,
  	"date" timestamp(3) with time zone,
  	"from" "enum_deals_offers_from" DEFAULT 'buyer',
  	"status" "enum_deals_offers_status" DEFAULT 'open',
  	"valid_until" timestamp(3) with time zone,
  	"conditions" varchar
  );
  
  CREATE TABLE "deals_checklist" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"done" boolean,
  	"item" varchar NOT NULL,
  	"due_date" timestamp(3) with time zone
  );
  
  CREATE TABLE "deals" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"listing_id" integer NOT NULL,
  	"buyer_id" integer NOT NULL,
  	"seller_id" integer,
  	"lead_id" integer,
  	"application_id" integer,
  	"agreed_price" numeric,
  	"reservation_date" timestamp(3) with time zone,
  	"reservation_until" timestamp(3) with time zone,
  	"reservation_fee" numeric,
  	"notary_name" varchar,
  	"notary_contact" varchar,
  	"notary_draft_sent_at" timestamp(3) with time zone,
  	"notary_appointment" timestamp(3) with time zone,
  	"contract_date" timestamp(3) with time zone,
  	"handover_date" timestamp(3) with time zone,
  	"cancel_reason" varchar,
  	"commission_basis" varchar,
  	"commission_buyer_is_consumer" boolean DEFAULT true,
  	"commission_buyer_share" numeric,
  	"commission_seller_share" numeric,
  	"commission_vat_rate" numeric DEFAULT 19,
  	"commission_buyer_net" numeric,
  	"commission_seller_net" numeric,
  	"commission_total_net" numeric,
  	"commission_warnings" varchar,
  	"status" "enum_deals_status" DEFAULT 'negotiation' NOT NULL,
  	"marketing_type" "enum_deals_marketing_type",
  	"agent_id" integer,
  	"completed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "invoices_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"description" varchar NOT NULL,
  	"quantity" numeric DEFAULT 1,
  	"unit_price" numeric NOT NULL,
  	"vat_rate" numeric DEFAULT 19
  );
  
  CREATE TABLE "invoices_payments" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"date" timestamp(3) with time zone NOT NULL,
  	"amount" numeric NOT NULL,
  	"note" varchar
  );
  
  CREATE TABLE "invoices" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"number" varchar,
  	"kind" "enum_invoices_kind" DEFAULT 'invoice',
  	"language" "enum_invoices_language" DEFAULT 'de',
  	"deal_id" integer,
  	"recipient_id" integer NOT NULL,
  	"cancels_id" integer,
  	"recipient_address" varchar,
  	"issue_date" timestamp(3) with time zone,
  	"service_date" timestamp(3) with time zone,
  	"due_date" timestamp(3) with time zone,
  	"intro" varchar,
  	"totals_net" numeric,
  	"totals_vat" numeric,
  	"totals_gross" numeric,
  	"notes" varchar,
  	"status" "enum_invoices_status" DEFAULT 'draft' NOT NULL,
  	"paid" numeric,
  	"agent_id" integer,
  	"sent_at" timestamp(3) with time zone,
  	"cancelled_by_id" integer,
  	"reminder_task_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "deals_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "invoices_id" integer;
  ALTER TABLE "agency_settings" ADD COLUMN "invoice_prefix" varchar DEFAULT 'RE';
  ALTER TABLE "agency_settings" ADD COLUMN "payment_term_days" numeric DEFAULT 14;
  ALTER TABLE "agency_settings" ADD COLUMN "tax_number" varchar;
  ALTER TABLE "agency_settings" ADD COLUMN "bank_name" varchar;
  ALTER TABLE "agency_settings" ADD COLUMN "iban" varchar;
  ALTER TABLE "agency_settings" ADD COLUMN "bic" varchar;
  ALTER TABLE "agency_settings_locales" ADD COLUMN "invoice_footer" varchar;
  ALTER TABLE "deals_offers" ADD CONSTRAINT "deals_offers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "deals_checklist" ADD CONSTRAINT "deals_checklist_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "deals" ADD CONSTRAINT "deals_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "deals" ADD CONSTRAINT "deals_buyer_id_contacts_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "deals" ADD CONSTRAINT "deals_seller_id_contacts_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "deals" ADD CONSTRAINT "deals_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "deals" ADD CONSTRAINT "deals_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "deals" ADD CONSTRAINT "deals_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "invoices_items" ADD CONSTRAINT "invoices_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "invoices_payments" ADD CONSTRAINT "invoices_payments_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "invoices" ADD CONSTRAINT "invoices_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "invoices" ADD CONSTRAINT "invoices_recipient_id_contacts_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancels_id_invoices_id_fk" FOREIGN KEY ("cancels_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "invoices" ADD CONSTRAINT "invoices_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancelled_by_id_invoices_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "deals_offers_order_idx" ON "deals_offers" USING btree ("_order");
  CREATE INDEX "deals_offers_parent_id_idx" ON "deals_offers" USING btree ("_parent_id");
  CREATE INDEX "deals_checklist_order_idx" ON "deals_checklist" USING btree ("_order");
  CREATE INDEX "deals_checklist_parent_id_idx" ON "deals_checklist" USING btree ("_parent_id");
  CREATE INDEX "deals_listing_idx" ON "deals" USING btree ("listing_id");
  CREATE INDEX "deals_buyer_idx" ON "deals" USING btree ("buyer_id");
  CREATE INDEX "deals_seller_idx" ON "deals" USING btree ("seller_id");
  CREATE INDEX "deals_lead_idx" ON "deals" USING btree ("lead_id");
  CREATE INDEX "deals_application_idx" ON "deals" USING btree ("application_id");
  CREATE INDEX "deals_status_idx" ON "deals" USING btree ("status");
  CREATE INDEX "deals_agent_idx" ON "deals" USING btree ("agent_id");
  CREATE INDEX "deals_updated_at_idx" ON "deals" USING btree ("updated_at");
  CREATE INDEX "deals_created_at_idx" ON "deals" USING btree ("created_at");
  CREATE INDEX "invoices_items_order_idx" ON "invoices_items" USING btree ("_order");
  CREATE INDEX "invoices_items_parent_id_idx" ON "invoices_items" USING btree ("_parent_id");
  CREATE INDEX "invoices_payments_order_idx" ON "invoices_payments" USING btree ("_order");
  CREATE INDEX "invoices_payments_parent_id_idx" ON "invoices_payments" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "invoices_number_idx" ON "invoices" USING btree ("number");
  CREATE INDEX "invoices_deal_idx" ON "invoices" USING btree ("deal_id");
  CREATE INDEX "invoices_recipient_idx" ON "invoices" USING btree ("recipient_id");
  CREATE INDEX "invoices_cancels_idx" ON "invoices" USING btree ("cancels_id");
  CREATE INDEX "invoices_status_idx" ON "invoices" USING btree ("status");
  CREATE INDEX "invoices_agent_idx" ON "invoices" USING btree ("agent_id");
  CREATE INDEX "invoices_cancelled_by_idx" ON "invoices" USING btree ("cancelled_by_id");
  CREATE INDEX "invoices_updated_at_idx" ON "invoices" USING btree ("updated_at");
  CREATE INDEX "invoices_created_at_idx" ON "invoices" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_deals_fk" FOREIGN KEY ("deals_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_invoices_fk" FOREIGN KEY ("invoices_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_deals_id_idx" ON "payload_locked_documents_rels" USING btree ("deals_id");
  CREATE INDEX "payload_locked_documents_rels_invoices_id_idx" ON "payload_locked_documents_rels" USING btree ("invoices_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "deals_offers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "deals_checklist" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "deals" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "invoices_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "invoices_payments" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "invoices" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "deals_offers" CASCADE;
  DROP TABLE "deals_checklist" CASCADE;
  DROP TABLE "deals" CASCADE;
  DROP TABLE "invoices_items" CASCADE;
  DROP TABLE "invoices_payments" CASCADE;
  DROP TABLE "invoices" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_deals_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_invoices_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention', 'ownerReports', 'calendarImport', 'viewingReminders', 'pollInbox');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_deals_id_idx";
  DROP INDEX "payload_locked_documents_rels_invoices_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "deals_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "invoices_id";
  ALTER TABLE "agency_settings" DROP COLUMN "invoice_prefix";
  ALTER TABLE "agency_settings" DROP COLUMN "payment_term_days";
  ALTER TABLE "agency_settings" DROP COLUMN "tax_number";
  ALTER TABLE "agency_settings" DROP COLUMN "bank_name";
  ALTER TABLE "agency_settings" DROP COLUMN "iban";
  ALTER TABLE "agency_settings" DROP COLUMN "bic";
  ALTER TABLE "agency_settings_locales" DROP COLUMN "invoice_footer";
  DROP TYPE "public"."enum_deals_offers_from";
  DROP TYPE "public"."enum_deals_offers_status";
  DROP TYPE "public"."enum_deals_status";
  DROP TYPE "public"."enum_deals_marketing_type";
  DROP TYPE "public"."enum_invoices_kind";
  DROP TYPE "public"."enum_invoices_language";
  DROP TYPE "public"."enum_invoices_status";`)
}
