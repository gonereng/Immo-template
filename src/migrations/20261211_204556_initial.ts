import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."_locales" AS ENUM('de', 'en');
  CREATE TYPE "public"."enum_listings_features" AS ENUM('balcony', 'terrace', 'garden', 'elevator', 'cellar', 'builtInKitchen', 'guestToilet', 'barrierFree', 'stepFree', 'garage', 'parkingSpace', 'undergroundParking', 'furnished', 'fireplace', 'floorHeating', 'airConditioning', 'solar', 'heatPump', 'monumentProtected', 'petsAllowed', 'sharedFlatSuitable', 'fibre');
  CREATE TYPE "public"."enum_listings_marketing_type" AS ENUM('sale', 'rent');
  CREATE TYPE "public"."enum_listings_property_type" AS ENUM('apartment', 'house', 'land', 'office', 'retail', 'hospitality', 'industrial', 'investment', 'parking', 'other');
  CREATE TYPE "public"."enum_listings_subtype" AS ENUM('apartment_floor', 'apartment_ground', 'apartment_penthouse', 'apartment_maisonette', 'apartment_loft', 'apartment_attic', 'apartment_souterrain', 'house_detached', 'house_semi', 'house_terraced', 'house_multi', 'house_villa', 'house_bungalow', 'house_farm');
  CREATE TYPE "public"."enum_listings_details_condition" AS ENUM('firstOccupancy', 'new', 'renovated', 'modernised', 'wellKept', 'needsRenovation', 'byArrangement');
  CREATE TYPE "public"."enum_listings_details_heating_type" AS ENUM('central', 'floor', 'district', 'underfloor', 'stove', 'heatPump', 'other');
  CREATE TYPE "public"."enum_listings_energy_certificate_type" AS ENUM('demand', 'consumption', 'notRequired', 'pending');
  CREATE TYPE "public"."enum_listings_energy_energy_class" AS ENUM('Aplus', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H');
  CREATE TYPE "public"."enum_listings_energy_primary_energy_source" AS ENUM('gas', 'oil', 'district', 'electricity', 'heatPump', 'pellets', 'wood', 'solar', 'geothermal', 'coal', 'liquidGas', 'other');
  CREATE TYPE "public"."enum_listings_mandate_type" AS ENUM('simple', 'exclusive', 'qualifiedExclusive');
  CREATE TYPE "public"."enum_listings_status" AS ENUM('draft', 'active', 'reserved', 'sold', 'rented', 'archived');
  CREATE TYPE "public"."enum__listings_v_version_features" AS ENUM('balcony', 'terrace', 'garden', 'elevator', 'cellar', 'builtInKitchen', 'guestToilet', 'barrierFree', 'stepFree', 'garage', 'parkingSpace', 'undergroundParking', 'furnished', 'fireplace', 'floorHeating', 'airConditioning', 'solar', 'heatPump', 'monumentProtected', 'petsAllowed', 'sharedFlatSuitable', 'fibre');
  CREATE TYPE "public"."enum__listings_v_version_marketing_type" AS ENUM('sale', 'rent');
  CREATE TYPE "public"."enum__listings_v_version_property_type" AS ENUM('apartment', 'house', 'land', 'office', 'retail', 'hospitality', 'industrial', 'investment', 'parking', 'other');
  CREATE TYPE "public"."enum__listings_v_version_subtype" AS ENUM('apartment_floor', 'apartment_ground', 'apartment_penthouse', 'apartment_maisonette', 'apartment_loft', 'apartment_attic', 'apartment_souterrain', 'house_detached', 'house_semi', 'house_terraced', 'house_multi', 'house_villa', 'house_bungalow', 'house_farm');
  CREATE TYPE "public"."enum__listings_v_version_details_condition" AS ENUM('firstOccupancy', 'new', 'renovated', 'modernised', 'wellKept', 'needsRenovation', 'byArrangement');
  CREATE TYPE "public"."enum__listings_v_version_details_heating_type" AS ENUM('central', 'floor', 'district', 'underfloor', 'stove', 'heatPump', 'other');
  CREATE TYPE "public"."enum__listings_v_version_energy_certificate_type" AS ENUM('demand', 'consumption', 'notRequired', 'pending');
  CREATE TYPE "public"."enum__listings_v_version_energy_energy_class" AS ENUM('Aplus', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H');
  CREATE TYPE "public"."enum__listings_v_version_energy_primary_energy_source" AS ENUM('gas', 'oil', 'district', 'electricity', 'heatPump', 'pellets', 'wood', 'solar', 'geothermal', 'coal', 'liquidGas', 'other');
  CREATE TYPE "public"."enum__listings_v_version_mandate_type" AS ENUM('simple', 'exclusive', 'qualifiedExclusive');
  CREATE TYPE "public"."enum__listings_v_version_status" AS ENUM('draft', 'active', 'reserved', 'sold', 'rented', 'archived');
  CREATE TYPE "public"."enum_leads_type" AS ENUM('buy', 'rent', 'sell', 'letOut', 'valuation', 'other');
  CREATE TYPE "public"."enum_leads_source" AS ENUM('website', 'immoscout24', 'immowelt', 'kleinanzeigen', 'otherPortal', 'phone', 'email', 'walkIn', 'referral', 'sign', 'other');
  CREATE TYPE "public"."enum_leads_priority" AS ENUM('low', 'normal', 'high');
  CREATE TYPE "public"."enum_leads_financing" AS ENUM('cash', 'approved', 'inProgress', 'unknown');
  CREATE TYPE "public"."enum_leads_status" AS ENUM('new', 'contacted', 'qualified', 'viewing', 'offer', 'won', 'lost');
  CREATE TYPE "public"."enum_contacts_types" AS ENUM('buyer', 'tenant', 'owner', 'seller', 'landlord', 'investor', 'partner', 'other');
  CREATE TYPE "public"."enum_contacts_salutation" AS ENUM('mr', 'ms', 'diverse', 'company');
  CREATE TYPE "public"."enum_contacts_preferred_language" AS ENUM('de', 'en');
  CREATE TYPE "public"."enum_viewings_type" AS ENUM('single', 'group', 'openHouse', 'virtual');
  CREATE TYPE "public"."enum_viewings_feedback_interest" AS ENUM('high', 'medium', 'low', 'none');
  CREATE TYPE "public"."enum_viewings_status" AS ENUM('scheduled', 'confirmed', 'done', 'cancelled', 'noShow');
  CREATE TYPE "public"."enum_tasks_priority" AS ENUM('low', 'normal', 'high');
  CREATE TYPE "public"."enum_tasks_status" AS ENUM('open', 'inProgress', 'done');
  CREATE TYPE "public"."enum_search_profiles_property_types" AS ENUM('apartment', 'house', 'land', 'office', 'retail', 'hospitality', 'industrial', 'investment', 'parking', 'other');
  CREATE TYPE "public"."enum_search_profiles_required_features" AS ENUM('balcony', 'terrace', 'garden', 'elevator', 'cellar', 'builtInKitchen', 'guestToilet', 'barrierFree', 'stepFree', 'garage', 'parkingSpace', 'undergroundParking', 'furnished', 'fireplace', 'floorHeating', 'airConditioning', 'solar', 'heatPump', 'monumentProtected', 'petsAllowed', 'sharedFlatSuitable', 'fibre');
  CREATE TYPE "public"."enum_search_profiles_marketing_type" AS ENUM('sale', 'rent');
  CREATE TYPE "public"."enum_activities_type" AS ENUM('note', 'call', 'email', 'meeting', 'viewing', 'statusChange', 'portalSync', 'match', 'system');
  CREATE TYPE "public"."enum_portals_type" AS ENUM('openimmo', 'immoscout24');
  CREATE TYPE "public"."enum_portals_lead_source" AS ENUM('immoscout24', 'immowelt', 'kleinanzeigen', 'otherPortal');
  CREATE TYPE "public"."enum_portal_publications_status" AS ENUM('pending', 'published', 'unpublished', 'error');
  CREATE TYPE "public"."enum_portal_publications_last_action" AS ENUM('publish', 'unpublish');
  CREATE TYPE "public"."enum_media_category" AS ENUM('photo', 'floorplan', 'map', 'other');
  CREATE TYPE "public"."enum_documents_type" AS ENUM('contract', 'landRegister', 'energyCertificate', 'floorPlan', 'declarationOfDivision', 'protocol', 'identity', 'other');
  CREATE TYPE "public"."enum_users_role" AS ENUM('admin', 'agent', 'assistant');
  CREATE TYPE "public"."enum_users_language" AS ENUM('de', 'en');
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention');
  CREATE TYPE "public"."enum_payload_jobs_log_state" AS ENUM('failed', 'succeeded');
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'portalSync', 'matchSearchProfiles', 'matchProfile', 'sendEmail', 'gdprRetention');
  CREATE TABLE "listings_features" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_listings_features",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "listings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"marketing_type" "enum_listings_marketing_type" DEFAULT 'sale' NOT NULL,
  	"property_type" "enum_listings_property_type" DEFAULT 'apartment' NOT NULL,
  	"subtype" "enum_listings_subtype",
  	"address_street" varchar,
  	"address_house_number" varchar,
  	"address_postal_code" varchar NOT NULL,
  	"address_city" varchar NOT NULL,
  	"address_district" varchar,
  	"address_state" varchar,
  	"address_country" varchar DEFAULT 'DE',
  	"address_latitude" numeric,
  	"address_longitude" numeric,
  	"address_show_full_address" boolean DEFAULT false,
  	"prices_purchase_price" numeric,
  	"prices_cold_rent" numeric,
  	"prices_additional_costs" numeric,
  	"prices_heating_costs" numeric,
  	"prices_total_rent" numeric,
  	"prices_deposit" numeric,
  	"prices_housing_allowance" numeric,
  	"prices_parking_price" numeric,
  	"prices_currency" varchar DEFAULT 'EUR',
  	"prices_price_on_request" boolean DEFAULT false,
  	"areas_living_area" numeric,
  	"areas_usable_area" numeric,
  	"areas_plot_area" numeric,
  	"areas_rooms" numeric,
  	"areas_bedrooms" numeric,
  	"areas_bathrooms" numeric,
  	"areas_floor" numeric,
  	"areas_number_of_floors" numeric,
  	"areas_parking_spaces" numeric,
  	"details_year_built" numeric,
  	"details_last_modernized" numeric,
  	"details_condition" "enum_listings_details_condition",
  	"details_heating_type" "enum_listings_details_heating_type",
  	"details_listed_building" boolean,
  	"energy_certificate_type" "enum_listings_energy_certificate_type",
  	"energy_energy_value" numeric,
  	"energy_energy_class" "enum_listings_energy_energy_class",
  	"energy_primary_energy_source" "enum_listings_energy_primary_energy_source",
  	"energy_building_year" numeric,
  	"energy_issue_date" timestamp(3) with time zone,
  	"energy_valid_until" timestamp(3) with time zone,
  	"energy_includes_hot_water" boolean,
  	"virtual_tour_url" varchar,
  	"video_url" varchar,
  	"owner_id" integer,
  	"mandate_type" "enum_listings_mandate_type",
  	"mandate_start" timestamp(3) with time zone,
  	"mandate_end" timestamp(3) with time zone,
  	"mandate_seller_commission" varchar,
  	"mandate_valuation" numeric,
  	"internal_notes" varchar,
  	"status" "enum_listings_status" DEFAULT 'draft' NOT NULL,
  	"reference_number" varchar,
  	"agent_id" integer,
  	"featured" boolean DEFAULT false,
  	"published_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "listings_locales" (
  	"title" varchar NOT NULL,
  	"short_description" varchar,
  	"description" varchar,
  	"features_description" varchar,
  	"location_description" varchar,
  	"other_information" varchar,
  	"prices_buyer_commission" varchar,
  	"prices_commission_note" varchar,
  	"details_available_from" varchar,
  	"slug" varchar,
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "listings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer,
  	"portals_id" integer
  );
  
  CREATE TABLE "_listings_v_version_features" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__listings_v_version_features",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_listings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_marketing_type" "enum__listings_v_version_marketing_type" DEFAULT 'sale' NOT NULL,
  	"version_property_type" "enum__listings_v_version_property_type" DEFAULT 'apartment' NOT NULL,
  	"version_subtype" "enum__listings_v_version_subtype",
  	"version_address_street" varchar,
  	"version_address_house_number" varchar,
  	"version_address_postal_code" varchar NOT NULL,
  	"version_address_city" varchar NOT NULL,
  	"version_address_district" varchar,
  	"version_address_state" varchar,
  	"version_address_country" varchar DEFAULT 'DE',
  	"version_address_latitude" numeric,
  	"version_address_longitude" numeric,
  	"version_address_show_full_address" boolean DEFAULT false,
  	"version_prices_purchase_price" numeric,
  	"version_prices_cold_rent" numeric,
  	"version_prices_additional_costs" numeric,
  	"version_prices_heating_costs" numeric,
  	"version_prices_total_rent" numeric,
  	"version_prices_deposit" numeric,
  	"version_prices_housing_allowance" numeric,
  	"version_prices_parking_price" numeric,
  	"version_prices_currency" varchar DEFAULT 'EUR',
  	"version_prices_price_on_request" boolean DEFAULT false,
  	"version_areas_living_area" numeric,
  	"version_areas_usable_area" numeric,
  	"version_areas_plot_area" numeric,
  	"version_areas_rooms" numeric,
  	"version_areas_bedrooms" numeric,
  	"version_areas_bathrooms" numeric,
  	"version_areas_floor" numeric,
  	"version_areas_number_of_floors" numeric,
  	"version_areas_parking_spaces" numeric,
  	"version_details_year_built" numeric,
  	"version_details_last_modernized" numeric,
  	"version_details_condition" "enum__listings_v_version_details_condition",
  	"version_details_heating_type" "enum__listings_v_version_details_heating_type",
  	"version_details_listed_building" boolean,
  	"version_energy_certificate_type" "enum__listings_v_version_energy_certificate_type",
  	"version_energy_energy_value" numeric,
  	"version_energy_energy_class" "enum__listings_v_version_energy_energy_class",
  	"version_energy_primary_energy_source" "enum__listings_v_version_energy_primary_energy_source",
  	"version_energy_building_year" numeric,
  	"version_energy_issue_date" timestamp(3) with time zone,
  	"version_energy_valid_until" timestamp(3) with time zone,
  	"version_energy_includes_hot_water" boolean,
  	"version_virtual_tour_url" varchar,
  	"version_video_url" varchar,
  	"version_owner_id" integer,
  	"version_mandate_type" "enum__listings_v_version_mandate_type",
  	"version_mandate_start" timestamp(3) with time zone,
  	"version_mandate_end" timestamp(3) with time zone,
  	"version_mandate_seller_commission" varchar,
  	"version_mandate_valuation" numeric,
  	"version_internal_notes" varchar,
  	"version_status" "enum__listings_v_version_status" DEFAULT 'draft' NOT NULL,
  	"version_reference_number" varchar,
  	"version_agent_id" integer,
  	"version_featured" boolean DEFAULT false,
  	"version_published_at" timestamp(3) with time zone,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_listings_v_locales" (
  	"version_title" varchar NOT NULL,
  	"version_short_description" varchar,
  	"version_description" varchar,
  	"version_features_description" varchar,
  	"version_location_description" varchar,
  	"version_other_information" varchar,
  	"version_prices_buyer_commission" varchar,
  	"version_prices_commission_note" varchar,
  	"version_details_available_from" varchar,
  	"version_slug" varchar,
  	"version_meta_title" varchar,
  	"version_meta_description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "_listings_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer,
  	"portals_id" integer
  );
  
  CREATE TABLE "leads" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"subject" varchar,
  	"contact_id" integer NOT NULL,
  	"listing_id" integer,
  	"type" "enum_leads_type" DEFAULT 'buy',
  	"source" "enum_leads_source" DEFAULT 'website',
  	"priority" "enum_leads_priority" DEFAULT 'normal',
  	"message" varchar,
  	"budget" numeric,
  	"financing" "enum_leads_financing",
  	"lost_reason" varchar,
  	"external_id" varchar,
  	"status" "enum_leads_status" DEFAULT 'new' NOT NULL,
  	"assigned_to_id" integer,
  	"next_follow_up" timestamp(3) with time zone,
  	"status_changed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "contacts_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_contacts_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "contacts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"display_name" varchar,
  	"salutation" "enum_contacts_salutation",
  	"title" varchar,
  	"first_name" varchar,
  	"last_name" varchar,
  	"company" varchar,
  	"email" varchar,
  	"phone" varchar,
  	"mobile" varchar,
  	"preferred_language" "enum_contacts_preferred_language" DEFAULT 'de',
  	"address_street" varchar,
  	"address_postal_code" varchar,
  	"address_city" varchar,
  	"address_country" varchar DEFAULT 'DE',
  	"notes" varchar,
  	"gdpr_consent_given" boolean,
  	"gdpr_marketing_opt_in" boolean,
  	"gdpr_consent_date" timestamp(3) with time zone,
  	"gdpr_consent_source" varchar,
  	"gdpr_consent_text" varchar,
  	"gdpr_erased_at" timestamp(3) with time zone,
  	"assigned_to_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "contacts_texts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "viewings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"listing_id" integer NOT NULL,
  	"contact_id" integer NOT NULL,
  	"lead_id" integer,
  	"start" timestamp(3) with time zone NOT NULL,
  	"end" timestamp(3) with time zone,
  	"type" "enum_viewings_type" DEFAULT 'single',
  	"meeting_point" varchar,
  	"notes" varchar,
  	"feedback_interest" "enum_viewings_feedback_interest",
  	"feedback_comment" varchar,
  	"status" "enum_viewings_status" DEFAULT 'scheduled' NOT NULL,
  	"agent_id" integer,
  	"send_confirmation" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "tasks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"description" varchar,
  	"due_date" timestamp(3) with time zone,
  	"priority" "enum_tasks_priority" DEFAULT 'normal',
  	"lead_id" integer,
  	"contact_id" integer,
  	"listing_id" integer,
  	"status" "enum_tasks_status" DEFAULT 'open',
  	"assigned_to_id" integer,
  	"completed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "search_profiles_property_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_search_profiles_property_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "search_profiles_required_features" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_search_profiles_required_features",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "search_profiles" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"contact_id" integer NOT NULL,
  	"marketing_type" "enum_search_profiles_marketing_type" DEFAULT 'sale',
  	"price_min" numeric,
  	"price_max" numeric,
  	"rooms_min" numeric,
  	"living_area_min" numeric,
  	"plot_area_min" numeric,
  	"active" boolean DEFAULT true,
  	"notify_contact" boolean DEFAULT true,
  	"assigned_to_id" integer,
  	"last_matched_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "search_profiles_texts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "search_profiles_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"listings_id" integer
  );
  
  CREATE TABLE "activities" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"type" "enum_activities_type" DEFAULT 'note' NOT NULL,
  	"summary" varchar NOT NULL,
  	"body" varchar,
  	"lead_id" integer,
  	"contact_id" integer,
  	"listing_id" integer,
  	"user_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "portals" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"type" "enum_portals_type" NOT NULL,
  	"lead_source" "enum_portals_lead_source",
  	"enabled" boolean DEFAULT true,
  	"test_mode" boolean DEFAULT true,
  	"ftp_host" varchar,
  	"ftp_port" numeric DEFAULT 21,
  	"ftp_secure" boolean DEFAULT false,
  	"ftp_user" varchar,
  	"ftp_password" varchar,
  	"ftp_directory" varchar DEFAULT '/',
  	"provider_id" varchar,
  	"is24_sandbox" boolean DEFAULT true,
  	"is24_consumer_key" varchar,
  	"is24_consumer_secret" varchar,
  	"is24_access_token" varchar,
  	"is24_access_token_secret" varchar,
  	"is24_publish_channel" numeric DEFAULT 10000,
  	"inbound_token" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "portal_publications" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"listing_id" integer NOT NULL,
  	"portal_id" integer NOT NULL,
  	"status" "enum_portal_publications_status" DEFAULT 'pending',
  	"last_action" "enum_portal_publications_last_action",
  	"external_id" varchar,
  	"external_url" varchar,
  	"last_synced_at" timestamp(3) with time zone,
  	"last_error" varchar,
  	"test_mode" boolean,
  	"log" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "media" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"category" "enum_media_category" DEFAULT 'photo',
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric,
  	"sizes_thumbnail_url" varchar,
  	"sizes_thumbnail_width" numeric,
  	"sizes_thumbnail_height" numeric,
  	"sizes_thumbnail_mime_type" varchar,
  	"sizes_thumbnail_filesize" numeric,
  	"sizes_thumbnail_filename" varchar,
  	"sizes_card_url" varchar,
  	"sizes_card_width" numeric,
  	"sizes_card_height" numeric,
  	"sizes_card_mime_type" varchar,
  	"sizes_card_filesize" numeric,
  	"sizes_card_filename" varchar,
  	"sizes_large_url" varchar,
  	"sizes_large_width" numeric,
  	"sizes_large_height" numeric,
  	"sizes_large_mime_type" varchar,
  	"sizes_large_filesize" numeric,
  	"sizes_large_filename" varchar
  );
  
  CREATE TABLE "media_locales" (
  	"alt" varchar,
  	"caption" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"type" "enum_documents_type",
  	"listing_id" integer,
  	"contact_id" integer,
  	"notes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "users_sessions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"created_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  
  CREATE TABLE "users" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"first_name" varchar,
  	"last_name" varchar,
  	"role" "enum_users_role" DEFAULT 'agent' NOT NULL,
  	"phone" varchar,
  	"mobile" varchar,
  	"photo_id" integer,
  	"language" "enum_users_language" DEFAULT 'de',
  	"notify_on_new_lead" boolean DEFAULT true,
  	"active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"enable_a_p_i_key" boolean,
  	"api_key" varchar,
  	"api_key_index" varchar,
  	"email" varchar NOT NULL,
  	"reset_password_token" varchar,
  	"reset_password_expiration" timestamp(3) with time zone,
  	"salt" varchar,
  	"hash" varchar,
  	"reset_password_requested_at" timestamp(3) with time zone,
  	"login_attempts" numeric DEFAULT 0,
  	"lock_until" timestamp(3) with time zone
  );
  
  CREATE TABLE "users_locales" (
  	"position" varchar,
  	"signature" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "payload_kv" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"data" jsonb NOT NULL
  );
  
  CREATE TABLE "payload_jobs_log" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"executed_at" timestamp(3) with time zone NOT NULL,
  	"completed_at" timestamp(3) with time zone NOT NULL,
  	"task_slug" "enum_payload_jobs_log_task_slug" NOT NULL,
  	"task_i_d" varchar NOT NULL,
  	"input" jsonb,
  	"output" jsonb,
  	"state" "enum_payload_jobs_log_state" NOT NULL,
  	"error" jsonb
  );
  
  CREATE TABLE "payload_jobs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"input" jsonb,
  	"completed_at" timestamp(3) with time zone,
  	"total_tried" numeric DEFAULT 0,
  	"has_error" boolean DEFAULT false,
  	"error" jsonb,
  	"task_slug" "enum_payload_jobs_task_slug",
  	"queue" varchar DEFAULT 'default',
  	"wait_until" timestamp(3) with time zone,
  	"processing" boolean DEFAULT false,
  	"meta" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_locked_documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"global_slug" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_locked_documents_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"listings_id" integer,
  	"leads_id" integer,
  	"contacts_id" integer,
  	"viewings_id" integer,
  	"tasks_id" integer,
  	"search_profiles_id" integer,
  	"activities_id" integer,
  	"portals_id" integer,
  	"portal_publications_id" integer,
  	"media_id" integer,
  	"documents_id" integer,
  	"users_id" integer
  );
  
  CREATE TABLE "payload_preferences" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"value" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_preferences_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  
  CREATE TABLE "payload_migrations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"batch" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "agency_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar DEFAULT 'Muster Immobilien' NOT NULL,
  	"legal_name" varchar,
  	"logo_id" integer,
  	"street" varchar,
  	"postal_code" varchar,
  	"city" varchar,
  	"phone" varchar,
  	"email" varchar,
  	"website" varchar,
  	"vat_id" varchar,
  	"trade_register" varchar,
  	"permit34c" varchar,
  	"listing_url_pattern" varchar DEFAULT 'https://www.example.com/{locale}/immobilien/{slug}',
  	"openimmo_provider_id" varchar,
  	"openimmo_anid" varchar,
  	"technical_email" varchar,
  	"auto_match_search_profiles" boolean DEFAULT true,
  	"lead_auto_reply" boolean DEFAULT true,
  	"data_retention_months" numeric DEFAULT 24,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "agency_settings_locales" (
  	"imprint" varchar,
  	"privacy_policy_url" varchar,
  	"consent_text" varchar DEFAULT 'Ich willige ein, dass meine Angaben zur Bearbeitung meiner Anfrage gespeichert und verarbeitet werden.',
  	"email_signature" varchar,
  	"default_buyer_commission" varchar DEFAULT '3,57 % inkl. MwSt.',
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "payload_jobs_stats" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"stats" jsonb,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "listings_features" ADD CONSTRAINT "listings_features_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "listings" ADD CONSTRAINT "listings_owner_id_contacts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "listings" ADD CONSTRAINT "listings_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "listings_locales" ADD CONSTRAINT "listings_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "listings_rels" ADD CONSTRAINT "listings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "listings_rels" ADD CONSTRAINT "listings_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "listings_rels" ADD CONSTRAINT "listings_rels_portals_fk" FOREIGN KEY ("portals_id") REFERENCES "public"."portals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_listings_v_version_features" ADD CONSTRAINT "_listings_v_version_features_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_listings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_listings_v" ADD CONSTRAINT "_listings_v_parent_id_listings_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_listings_v" ADD CONSTRAINT "_listings_v_version_owner_id_contacts_id_fk" FOREIGN KEY ("version_owner_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_listings_v" ADD CONSTRAINT "_listings_v_version_agent_id_users_id_fk" FOREIGN KEY ("version_agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_listings_v_locales" ADD CONSTRAINT "_listings_v_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_listings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_listings_v_rels" ADD CONSTRAINT "_listings_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_listings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_listings_v_rels" ADD CONSTRAINT "_listings_v_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_listings_v_rels" ADD CONSTRAINT "_listings_v_rels_portals_fk" FOREIGN KEY ("portals_id") REFERENCES "public"."portals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "leads" ADD CONSTRAINT "leads_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "leads" ADD CONSTRAINT "leads_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "contacts_types" ADD CONSTRAINT "contacts_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "contacts" ADD CONSTRAINT "contacts_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "contacts_texts" ADD CONSTRAINT "contacts_texts_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "viewings" ADD CONSTRAINT "viewings_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "viewings" ADD CONSTRAINT "viewings_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "viewings" ADD CONSTRAINT "viewings_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "viewings" ADD CONSTRAINT "viewings_agent_id_users_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "search_profiles_property_types" ADD CONSTRAINT "search_profiles_property_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "search_profiles_required_features" ADD CONSTRAINT "search_profiles_required_features_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "search_profiles" ADD CONSTRAINT "search_profiles_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "search_profiles" ADD CONSTRAINT "search_profiles_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "search_profiles_texts" ADD CONSTRAINT "search_profiles_texts_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "search_profiles_rels" ADD CONSTRAINT "search_profiles_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "search_profiles_rels" ADD CONSTRAINT "search_profiles_rels_listings_fk" FOREIGN KEY ("listings_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "activities" ADD CONSTRAINT "activities_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "activities" ADD CONSTRAINT "activities_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "activities" ADD CONSTRAINT "activities_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "activities" ADD CONSTRAINT "activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "portal_publications" ADD CONSTRAINT "portal_publications_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "portal_publications" ADD CONSTRAINT "portal_publications_portal_id_portals_id_fk" FOREIGN KEY ("portal_id") REFERENCES "public"."portals"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "media_locales" ADD CONSTRAINT "media_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "documents" ADD CONSTRAINT "documents_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "documents" ADD CONSTRAINT "documents_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "users_sessions" ADD CONSTRAINT "users_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "users" ADD CONSTRAINT "users_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "users_locales" ADD CONSTRAINT "users_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_jobs_log" ADD CONSTRAINT "payload_jobs_log_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."payload_jobs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_locked_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_listings_fk" FOREIGN KEY ("listings_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_leads_fk" FOREIGN KEY ("leads_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_contacts_fk" FOREIGN KEY ("contacts_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_viewings_fk" FOREIGN KEY ("viewings_id") REFERENCES "public"."viewings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tasks_fk" FOREIGN KEY ("tasks_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_search_profiles_fk" FOREIGN KEY ("search_profiles_id") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_activities_fk" FOREIGN KEY ("activities_id") REFERENCES "public"."activities"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_portals_fk" FOREIGN KEY ("portals_id") REFERENCES "public"."portals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_portal_publications_fk" FOREIGN KEY ("portal_publications_id") REFERENCES "public"."portal_publications"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documents_fk" FOREIGN KEY ("documents_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_preferences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "agency_settings" ADD CONSTRAINT "agency_settings_logo_id_media_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "agency_settings_locales" ADD CONSTRAINT "agency_settings_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."agency_settings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "listings_features_order_idx" ON "listings_features" USING btree ("order");
  CREATE INDEX "listings_features_parent_idx" ON "listings_features" USING btree ("parent_id");
  CREATE INDEX "listings_address_address_city_idx" ON "listings" USING btree ("address_city");
  CREATE INDEX "listings_owner_idx" ON "listings" USING btree ("owner_id");
  CREATE INDEX "listings_status_idx" ON "listings" USING btree ("status");
  CREATE UNIQUE INDEX "listings_reference_number_idx" ON "listings" USING btree ("reference_number");
  CREATE INDEX "listings_agent_idx" ON "listings" USING btree ("agent_id");
  CREATE INDEX "listings_updated_at_idx" ON "listings" USING btree ("updated_at");
  CREATE INDEX "listings_created_at_idx" ON "listings" USING btree ("created_at");
  CREATE INDEX "listings_slug_idx" ON "listings_locales" USING btree ("slug","_locale");
  CREATE UNIQUE INDEX "listings_locales_locale_parent_id_unique" ON "listings_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "listings_locales_parent_id_idx" ON "listings_locales" USING btree ("_parent_id");
  CREATE INDEX "listings_rels_order_idx" ON "listings_rels" USING btree ("order");
  CREATE INDEX "listings_rels_parent_idx" ON "listings_rels" USING btree ("parent_id");
  CREATE INDEX "listings_rels_path_idx" ON "listings_rels" USING btree ("path");
  CREATE INDEX "listings_rels_media_id_idx" ON "listings_rels" USING btree ("media_id");
  CREATE INDEX "listings_rels_portals_id_idx" ON "listings_rels" USING btree ("portals_id");
  CREATE INDEX "_listings_v_version_features_order_idx" ON "_listings_v_version_features" USING btree ("order");
  CREATE INDEX "_listings_v_version_features_parent_idx" ON "_listings_v_version_features" USING btree ("parent_id");
  CREATE INDEX "_listings_v_parent_idx" ON "_listings_v" USING btree ("parent_id");
  CREATE INDEX "_listings_v_version_address_version_address_city_idx" ON "_listings_v" USING btree ("version_address_city");
  CREATE INDEX "_listings_v_version_version_owner_idx" ON "_listings_v" USING btree ("version_owner_id");
  CREATE INDEX "_listings_v_version_version_status_idx" ON "_listings_v" USING btree ("version_status");
  CREATE INDEX "_listings_v_version_version_reference_number_idx" ON "_listings_v" USING btree ("version_reference_number");
  CREATE INDEX "_listings_v_version_version_agent_idx" ON "_listings_v" USING btree ("version_agent_id");
  CREATE INDEX "_listings_v_version_version_updated_at_idx" ON "_listings_v" USING btree ("version_updated_at");
  CREATE INDEX "_listings_v_version_version_created_at_idx" ON "_listings_v" USING btree ("version_created_at");
  CREATE INDEX "_listings_v_created_at_idx" ON "_listings_v" USING btree ("created_at");
  CREATE INDEX "_listings_v_updated_at_idx" ON "_listings_v" USING btree ("updated_at");
  CREATE INDEX "_listings_v_version_version_slug_idx" ON "_listings_v_locales" USING btree ("version_slug","_locale");
  CREATE UNIQUE INDEX "_listings_v_locales_locale_parent_id_unique" ON "_listings_v_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_listings_v_locales_parent_id_idx" ON "_listings_v_locales" USING btree ("_parent_id");
  CREATE INDEX "_listings_v_rels_order_idx" ON "_listings_v_rels" USING btree ("order");
  CREATE INDEX "_listings_v_rels_parent_idx" ON "_listings_v_rels" USING btree ("parent_id");
  CREATE INDEX "_listings_v_rels_path_idx" ON "_listings_v_rels" USING btree ("path");
  CREATE INDEX "_listings_v_rels_media_id_idx" ON "_listings_v_rels" USING btree ("media_id");
  CREATE INDEX "_listings_v_rels_portals_id_idx" ON "_listings_v_rels" USING btree ("portals_id");
  CREATE INDEX "leads_contact_idx" ON "leads" USING btree ("contact_id");
  CREATE INDEX "leads_listing_idx" ON "leads" USING btree ("listing_id");
  CREATE INDEX "leads_external_id_idx" ON "leads" USING btree ("external_id");
  CREATE INDEX "leads_status_idx" ON "leads" USING btree ("status");
  CREATE INDEX "leads_assigned_to_idx" ON "leads" USING btree ("assigned_to_id");
  CREATE INDEX "leads_updated_at_idx" ON "leads" USING btree ("updated_at");
  CREATE INDEX "leads_created_at_idx" ON "leads" USING btree ("created_at");
  CREATE INDEX "contacts_types_order_idx" ON "contacts_types" USING btree ("order");
  CREATE INDEX "contacts_types_parent_idx" ON "contacts_types" USING btree ("parent_id");
  CREATE INDEX "contacts_display_name_idx" ON "contacts" USING btree ("display_name");
  CREATE INDEX "contacts_email_idx" ON "contacts" USING btree ("email");
  CREATE INDEX "contacts_assigned_to_idx" ON "contacts" USING btree ("assigned_to_id");
  CREATE INDEX "contacts_updated_at_idx" ON "contacts" USING btree ("updated_at");
  CREATE INDEX "contacts_created_at_idx" ON "contacts" USING btree ("created_at");
  CREATE INDEX "contacts_texts_order_parent" ON "contacts_texts" USING btree ("order","parent_id");
  CREATE INDEX "viewings_listing_idx" ON "viewings" USING btree ("listing_id");
  CREATE INDEX "viewings_contact_idx" ON "viewings" USING btree ("contact_id");
  CREATE INDEX "viewings_lead_idx" ON "viewings" USING btree ("lead_id");
  CREATE INDEX "viewings_agent_idx" ON "viewings" USING btree ("agent_id");
  CREATE INDEX "viewings_updated_at_idx" ON "viewings" USING btree ("updated_at");
  CREATE INDEX "viewings_created_at_idx" ON "viewings" USING btree ("created_at");
  CREATE INDEX "tasks_lead_idx" ON "tasks" USING btree ("lead_id");
  CREATE INDEX "tasks_contact_idx" ON "tasks" USING btree ("contact_id");
  CREATE INDEX "tasks_listing_idx" ON "tasks" USING btree ("listing_id");
  CREATE INDEX "tasks_assigned_to_idx" ON "tasks" USING btree ("assigned_to_id");
  CREATE INDEX "tasks_updated_at_idx" ON "tasks" USING btree ("updated_at");
  CREATE INDEX "tasks_created_at_idx" ON "tasks" USING btree ("created_at");
  CREATE INDEX "search_profiles_property_types_order_idx" ON "search_profiles_property_types" USING btree ("order");
  CREATE INDEX "search_profiles_property_types_parent_idx" ON "search_profiles_property_types" USING btree ("parent_id");
  CREATE INDEX "search_profiles_required_features_order_idx" ON "search_profiles_required_features" USING btree ("order");
  CREATE INDEX "search_profiles_required_features_parent_idx" ON "search_profiles_required_features" USING btree ("parent_id");
  CREATE INDEX "search_profiles_contact_idx" ON "search_profiles" USING btree ("contact_id");
  CREATE INDEX "search_profiles_assigned_to_idx" ON "search_profiles" USING btree ("assigned_to_id");
  CREATE INDEX "search_profiles_updated_at_idx" ON "search_profiles" USING btree ("updated_at");
  CREATE INDEX "search_profiles_created_at_idx" ON "search_profiles" USING btree ("created_at");
  CREATE INDEX "search_profiles_texts_order_parent" ON "search_profiles_texts" USING btree ("order","parent_id");
  CREATE INDEX "search_profiles_rels_order_idx" ON "search_profiles_rels" USING btree ("order");
  CREATE INDEX "search_profiles_rels_parent_idx" ON "search_profiles_rels" USING btree ("parent_id");
  CREATE INDEX "search_profiles_rels_path_idx" ON "search_profiles_rels" USING btree ("path");
  CREATE INDEX "search_profiles_rels_listings_id_idx" ON "search_profiles_rels" USING btree ("listings_id");
  CREATE INDEX "activities_lead_idx" ON "activities" USING btree ("lead_id");
  CREATE INDEX "activities_contact_idx" ON "activities" USING btree ("contact_id");
  CREATE INDEX "activities_listing_idx" ON "activities" USING btree ("listing_id");
  CREATE INDEX "activities_user_idx" ON "activities" USING btree ("user_id");
  CREATE INDEX "activities_updated_at_idx" ON "activities" USING btree ("updated_at");
  CREATE INDEX "activities_created_at_idx" ON "activities" USING btree ("created_at");
  CREATE INDEX "portals_updated_at_idx" ON "portals" USING btree ("updated_at");
  CREATE INDEX "portals_created_at_idx" ON "portals" USING btree ("created_at");
  CREATE INDEX "portal_publications_listing_idx" ON "portal_publications" USING btree ("listing_id");
  CREATE INDEX "portal_publications_portal_idx" ON "portal_publications" USING btree ("portal_id");
  CREATE INDEX "portal_publications_updated_at_idx" ON "portal_publications" USING btree ("updated_at");
  CREATE INDEX "portal_publications_created_at_idx" ON "portal_publications" USING btree ("created_at");
  CREATE UNIQUE INDEX "listing_portal_idx" ON "portal_publications" USING btree ("listing_id","portal_id");
  CREATE INDEX "media_updated_at_idx" ON "media" USING btree ("updated_at");
  CREATE INDEX "media_created_at_idx" ON "media" USING btree ("created_at");
  CREATE UNIQUE INDEX "media_filename_idx" ON "media" USING btree ("filename");
  CREATE INDEX "media_sizes_thumbnail_sizes_thumbnail_filename_idx" ON "media" USING btree ("sizes_thumbnail_filename");
  CREATE INDEX "media_sizes_card_sizes_card_filename_idx" ON "media" USING btree ("sizes_card_filename");
  CREATE INDEX "media_sizes_large_sizes_large_filename_idx" ON "media" USING btree ("sizes_large_filename");
  CREATE UNIQUE INDEX "media_locales_locale_parent_id_unique" ON "media_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "media_locales_parent_id_idx" ON "media_locales" USING btree ("_parent_id");
  CREATE INDEX "documents_listing_idx" ON "documents" USING btree ("listing_id");
  CREATE INDEX "documents_contact_idx" ON "documents" USING btree ("contact_id");
  CREATE INDEX "documents_updated_at_idx" ON "documents" USING btree ("updated_at");
  CREATE INDEX "documents_created_at_idx" ON "documents" USING btree ("created_at");
  CREATE UNIQUE INDEX "documents_filename_idx" ON "documents" USING btree ("filename");
  CREATE INDEX "users_sessions_order_idx" ON "users_sessions" USING btree ("_order");
  CREATE INDEX "users_sessions_parent_id_idx" ON "users_sessions" USING btree ("_parent_id");
  CREATE INDEX "users_photo_idx" ON "users" USING btree ("photo_id");
  CREATE INDEX "users_updated_at_idx" ON "users" USING btree ("updated_at");
  CREATE INDEX "users_created_at_idx" ON "users" USING btree ("created_at");
  CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");
  CREATE UNIQUE INDEX "users_locales_locale_parent_id_unique" ON "users_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "users_locales_parent_id_idx" ON "users_locales" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "payload_kv_key_idx" ON "payload_kv" USING btree ("key");
  CREATE INDEX "payload_jobs_log_order_idx" ON "payload_jobs_log" USING btree ("_order");
  CREATE INDEX "payload_jobs_log_parent_id_idx" ON "payload_jobs_log" USING btree ("_parent_id");
  CREATE INDEX "payload_jobs_completed_at_idx" ON "payload_jobs" USING btree ("completed_at");
  CREATE INDEX "payload_jobs_total_tried_idx" ON "payload_jobs" USING btree ("total_tried");
  CREATE INDEX "payload_jobs_has_error_idx" ON "payload_jobs" USING btree ("has_error");
  CREATE INDEX "payload_jobs_task_slug_idx" ON "payload_jobs" USING btree ("task_slug");
  CREATE INDEX "payload_jobs_queue_idx" ON "payload_jobs" USING btree ("queue");
  CREATE INDEX "payload_jobs_wait_until_idx" ON "payload_jobs" USING btree ("wait_until");
  CREATE INDEX "payload_jobs_processing_idx" ON "payload_jobs" USING btree ("processing");
  CREATE INDEX "payload_jobs_updated_at_idx" ON "payload_jobs" USING btree ("updated_at");
  CREATE INDEX "payload_jobs_created_at_idx" ON "payload_jobs" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_global_slug_idx" ON "payload_locked_documents" USING btree ("global_slug");
  CREATE INDEX "payload_locked_documents_updated_at_idx" ON "payload_locked_documents" USING btree ("updated_at");
  CREATE INDEX "payload_locked_documents_created_at_idx" ON "payload_locked_documents" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_rels_order_idx" ON "payload_locked_documents_rels" USING btree ("order");
  CREATE INDEX "payload_locked_documents_rels_parent_idx" ON "payload_locked_documents_rels" USING btree ("parent_id");
  CREATE INDEX "payload_locked_documents_rels_path_idx" ON "payload_locked_documents_rels" USING btree ("path");
  CREATE INDEX "payload_locked_documents_rels_listings_id_idx" ON "payload_locked_documents_rels" USING btree ("listings_id");
  CREATE INDEX "payload_locked_documents_rels_leads_id_idx" ON "payload_locked_documents_rels" USING btree ("leads_id");
  CREATE INDEX "payload_locked_documents_rels_contacts_id_idx" ON "payload_locked_documents_rels" USING btree ("contacts_id");
  CREATE INDEX "payload_locked_documents_rels_viewings_id_idx" ON "payload_locked_documents_rels" USING btree ("viewings_id");
  CREATE INDEX "payload_locked_documents_rels_tasks_id_idx" ON "payload_locked_documents_rels" USING btree ("tasks_id");
  CREATE INDEX "payload_locked_documents_rels_search_profiles_id_idx" ON "payload_locked_documents_rels" USING btree ("search_profiles_id");
  CREATE INDEX "payload_locked_documents_rels_activities_id_idx" ON "payload_locked_documents_rels" USING btree ("activities_id");
  CREATE INDEX "payload_locked_documents_rels_portals_id_idx" ON "payload_locked_documents_rels" USING btree ("portals_id");
  CREATE INDEX "payload_locked_documents_rels_portal_publications_id_idx" ON "payload_locked_documents_rels" USING btree ("portal_publications_id");
  CREATE INDEX "payload_locked_documents_rels_media_id_idx" ON "payload_locked_documents_rels" USING btree ("media_id");
  CREATE INDEX "payload_locked_documents_rels_documents_id_idx" ON "payload_locked_documents_rels" USING btree ("documents_id");
  CREATE INDEX "payload_locked_documents_rels_users_id_idx" ON "payload_locked_documents_rels" USING btree ("users_id");
  CREATE INDEX "payload_preferences_key_idx" ON "payload_preferences" USING btree ("key");
  CREATE INDEX "payload_preferences_updated_at_idx" ON "payload_preferences" USING btree ("updated_at");
  CREATE INDEX "payload_preferences_created_at_idx" ON "payload_preferences" USING btree ("created_at");
  CREATE INDEX "payload_preferences_rels_order_idx" ON "payload_preferences_rels" USING btree ("order");
  CREATE INDEX "payload_preferences_rels_parent_idx" ON "payload_preferences_rels" USING btree ("parent_id");
  CREATE INDEX "payload_preferences_rels_path_idx" ON "payload_preferences_rels" USING btree ("path");
  CREATE INDEX "payload_preferences_rels_users_id_idx" ON "payload_preferences_rels" USING btree ("users_id");
  CREATE INDEX "payload_migrations_updated_at_idx" ON "payload_migrations" USING btree ("updated_at");
  CREATE INDEX "payload_migrations_created_at_idx" ON "payload_migrations" USING btree ("created_at");
  CREATE INDEX "agency_settings_logo_idx" ON "agency_settings" USING btree ("logo_id");
  CREATE UNIQUE INDEX "agency_settings_locales_locale_parent_id_unique" ON "agency_settings_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "agency_settings_locales_parent_id_idx" ON "agency_settings_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "listings_features" CASCADE;
  DROP TABLE "listings" CASCADE;
  DROP TABLE "listings_locales" CASCADE;
  DROP TABLE "listings_rels" CASCADE;
  DROP TABLE "_listings_v_version_features" CASCADE;
  DROP TABLE "_listings_v" CASCADE;
  DROP TABLE "_listings_v_locales" CASCADE;
  DROP TABLE "_listings_v_rels" CASCADE;
  DROP TABLE "leads" CASCADE;
  DROP TABLE "contacts_types" CASCADE;
  DROP TABLE "contacts" CASCADE;
  DROP TABLE "contacts_texts" CASCADE;
  DROP TABLE "viewings" CASCADE;
  DROP TABLE "tasks" CASCADE;
  DROP TABLE "search_profiles_property_types" CASCADE;
  DROP TABLE "search_profiles_required_features" CASCADE;
  DROP TABLE "search_profiles" CASCADE;
  DROP TABLE "search_profiles_texts" CASCADE;
  DROP TABLE "search_profiles_rels" CASCADE;
  DROP TABLE "activities" CASCADE;
  DROP TABLE "portals" CASCADE;
  DROP TABLE "portal_publications" CASCADE;
  DROP TABLE "media" CASCADE;
  DROP TABLE "media_locales" CASCADE;
  DROP TABLE "documents" CASCADE;
  DROP TABLE "users_sessions" CASCADE;
  DROP TABLE "users" CASCADE;
  DROP TABLE "users_locales" CASCADE;
  DROP TABLE "payload_kv" CASCADE;
  DROP TABLE "payload_jobs_log" CASCADE;
  DROP TABLE "payload_jobs" CASCADE;
  DROP TABLE "payload_locked_documents" CASCADE;
  DROP TABLE "payload_locked_documents_rels" CASCADE;
  DROP TABLE "payload_preferences" CASCADE;
  DROP TABLE "payload_preferences_rels" CASCADE;
  DROP TABLE "payload_migrations" CASCADE;
  DROP TABLE "agency_settings" CASCADE;
  DROP TABLE "agency_settings_locales" CASCADE;
  DROP TABLE "payload_jobs_stats" CASCADE;
  DROP TYPE "public"."_locales";
  DROP TYPE "public"."enum_listings_features";
  DROP TYPE "public"."enum_listings_marketing_type";
  DROP TYPE "public"."enum_listings_property_type";
  DROP TYPE "public"."enum_listings_subtype";
  DROP TYPE "public"."enum_listings_details_condition";
  DROP TYPE "public"."enum_listings_details_heating_type";
  DROP TYPE "public"."enum_listings_energy_certificate_type";
  DROP TYPE "public"."enum_listings_energy_energy_class";
  DROP TYPE "public"."enum_listings_energy_primary_energy_source";
  DROP TYPE "public"."enum_listings_mandate_type";
  DROP TYPE "public"."enum_listings_status";
  DROP TYPE "public"."enum__listings_v_version_features";
  DROP TYPE "public"."enum__listings_v_version_marketing_type";
  DROP TYPE "public"."enum__listings_v_version_property_type";
  DROP TYPE "public"."enum__listings_v_version_subtype";
  DROP TYPE "public"."enum__listings_v_version_details_condition";
  DROP TYPE "public"."enum__listings_v_version_details_heating_type";
  DROP TYPE "public"."enum__listings_v_version_energy_certificate_type";
  DROP TYPE "public"."enum__listings_v_version_energy_energy_class";
  DROP TYPE "public"."enum__listings_v_version_energy_primary_energy_source";
  DROP TYPE "public"."enum__listings_v_version_mandate_type";
  DROP TYPE "public"."enum__listings_v_version_status";
  DROP TYPE "public"."enum_leads_type";
  DROP TYPE "public"."enum_leads_source";
  DROP TYPE "public"."enum_leads_priority";
  DROP TYPE "public"."enum_leads_financing";
  DROP TYPE "public"."enum_leads_status";
  DROP TYPE "public"."enum_contacts_types";
  DROP TYPE "public"."enum_contacts_salutation";
  DROP TYPE "public"."enum_contacts_preferred_language";
  DROP TYPE "public"."enum_viewings_type";
  DROP TYPE "public"."enum_viewings_feedback_interest";
  DROP TYPE "public"."enum_viewings_status";
  DROP TYPE "public"."enum_tasks_priority";
  DROP TYPE "public"."enum_tasks_status";
  DROP TYPE "public"."enum_search_profiles_property_types";
  DROP TYPE "public"."enum_search_profiles_required_features";
  DROP TYPE "public"."enum_search_profiles_marketing_type";
  DROP TYPE "public"."enum_activities_type";
  DROP TYPE "public"."enum_portals_type";
  DROP TYPE "public"."enum_portals_lead_source";
  DROP TYPE "public"."enum_portal_publications_status";
  DROP TYPE "public"."enum_portal_publications_last_action";
  DROP TYPE "public"."enum_media_category";
  DROP TYPE "public"."enum_documents_type";
  DROP TYPE "public"."enum_users_role";
  DROP TYPE "public"."enum_users_language";
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  DROP TYPE "public"."enum_payload_jobs_log_state";
  DROP TYPE "public"."enum_payload_jobs_task_slug";`)
}
