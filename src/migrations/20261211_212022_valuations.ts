import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_valuations_features" AS ENUM('balcony', 'terrace', 'garden', 'elevator', 'cellar', 'builtInKitchen', 'guestToilet', 'barrierFree', 'stepFree', 'garage', 'parkingSpace', 'undergroundParking', 'furnished', 'fireplace', 'floorHeating', 'airConditioning', 'solar', 'heatPump', 'monumentProtected', 'petsAllowed', 'sharedFlatSuitable', 'fibre');
  CREATE TYPE "public"."enum_valuations_marketing_type" AS ENUM('sale', 'rent');
  CREATE TYPE "public"."enum_valuations_property_type" AS ENUM('apartment', 'house');
  CREATE TYPE "public"."enum_valuations_condition" AS ENUM('firstOccupancy', 'new', 'renovated', 'modernised', 'wellKept', 'needsRenovation', 'byArrangement');
  CREATE TYPE "public"."enum_valuations_reason" AS ENUM('sell', 'letOut', 'inheritance', 'separation', 'financing', 'curiosity');
  CREATE TYPE "public"."enum_valuations_timeframe" AS ENUM('asap', '3m', '6m', '12m', 'none');
  CREATE TYPE "public"."enum_valuations_estimate_basis" AS ENUM('comparables', 'market', 'mixed', 'none');
  CREATE TYPE "public"."enum_valuations_source" AS ENUM('website', 'manual');
  CREATE TYPE "public"."enum_market_prices_marketing_type" AS ENUM('sale', 'rent');
  CREATE TYPE "public"."enum_market_prices_property_type" AS ENUM('apartment', 'house', 'all');
  CREATE TYPE "public"."enum_agency_settings_valuation_result" AS ENUM('range', 'none');
  CREATE TABLE "valuations_features" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_valuations_features",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "valuations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"marketing_type" "enum_valuations_marketing_type" DEFAULT 'sale',
  	"property_type" "enum_valuations_property_type" DEFAULT 'apartment',
  	"address_street" varchar,
  	"address_postal_code" varchar NOT NULL,
  	"address_city" varchar,
  	"living_area" numeric NOT NULL,
  	"plot_area" numeric,
  	"rooms" numeric,
  	"year_built" numeric,
  	"condition" "enum_valuations_condition",
  	"reason" "enum_valuations_reason",
  	"timeframe" "enum_valuations_timeframe",
  	"estimate_low" numeric,
  	"estimate_value" numeric,
  	"estimate_high" numeric,
  	"estimate_price_per_sqm" numeric,
  	"estimate_basis" "enum_valuations_estimate_basis",
  	"estimate_comparables" numeric,
  	"estimate_adjustments" jsonb,
  	"agent_value" numeric,
  	"notes" varchar,
  	"contact_id" integer,
  	"lead_id" integer,
  	"assigned_to_id" integer,
  	"source" "enum_valuations_source" DEFAULT 'manual',
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "market_prices" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"postal_code" varchar,
  	"city" varchar,
  	"marketing_type" "enum_market_prices_marketing_type" DEFAULT 'sale' NOT NULL,
  	"property_type" "enum_market_prices_property_type" DEFAULT 'apartment' NOT NULL,
  	"price_per_sqm" numeric NOT NULL,
  	"valid_from" timestamp(3) with time zone,
  	"source" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "valuations_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "market_prices_id" integer;
  ALTER TABLE "agency_settings" ADD COLUMN "valuation_result" "enum_agency_settings_valuation_result" DEFAULT 'range';
  ALTER TABLE "valuations_features" ADD CONSTRAINT "valuations_features_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."valuations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "valuations" ADD CONSTRAINT "valuations_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "valuations" ADD CONSTRAINT "valuations_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "valuations" ADD CONSTRAINT "valuations_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "valuations_features_order_idx" ON "valuations_features" USING btree ("order");
  CREATE INDEX "valuations_features_parent_idx" ON "valuations_features" USING btree ("parent_id");
  CREATE INDEX "valuations_contact_idx" ON "valuations" USING btree ("contact_id");
  CREATE INDEX "valuations_lead_idx" ON "valuations" USING btree ("lead_id");
  CREATE INDEX "valuations_assigned_to_idx" ON "valuations" USING btree ("assigned_to_id");
  CREATE INDEX "valuations_updated_at_idx" ON "valuations" USING btree ("updated_at");
  CREATE INDEX "valuations_created_at_idx" ON "valuations" USING btree ("created_at");
  CREATE INDEX "market_prices_postal_code_idx" ON "market_prices" USING btree ("postal_code");
  CREATE INDEX "market_prices_city_idx" ON "market_prices" USING btree ("city");
  CREATE INDEX "market_prices_updated_at_idx" ON "market_prices" USING btree ("updated_at");
  CREATE INDEX "market_prices_created_at_idx" ON "market_prices" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_valuations_fk" FOREIGN KEY ("valuations_id") REFERENCES "public"."valuations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_market_prices_fk" FOREIGN KEY ("market_prices_id") REFERENCES "public"."market_prices"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_valuations_id_idx" ON "payload_locked_documents_rels" USING btree ("valuations_id");
  CREATE INDEX "payload_locked_documents_rels_market_prices_id_idx" ON "payload_locked_documents_rels" USING btree ("market_prices_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "valuations_features" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "valuations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "market_prices" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "valuations_features" CASCADE;
  DROP TABLE "valuations" CASCADE;
  DROP TABLE "market_prices" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_valuations_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_market_prices_fk";
  
  DROP INDEX "payload_locked_documents_rels_valuations_id_idx";
  DROP INDEX "payload_locked_documents_rels_market_prices_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "valuations_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "market_prices_id";
  ALTER TABLE "agency_settings" DROP COLUMN "valuation_result";
  DROP TYPE "public"."enum_valuations_features";
  DROP TYPE "public"."enum_valuations_marketing_type";
  DROP TYPE "public"."enum_valuations_property_type";
  DROP TYPE "public"."enum_valuations_condition";
  DROP TYPE "public"."enum_valuations_reason";
  DROP TYPE "public"."enum_valuations_timeframe";
  DROP TYPE "public"."enum_valuations_estimate_basis";
  DROP TYPE "public"."enum_valuations_source";
  DROP TYPE "public"."enum_market_prices_marketing_type";
  DROP TYPE "public"."enum_market_prices_property_type";
  DROP TYPE "public"."enum_agency_settings_valuation_result";`)
}
