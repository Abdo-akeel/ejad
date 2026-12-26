/**
 * مخطط القاعدة وترقياتها بترتيبها. الجداول من prisma/schema.prisma، ومعها القيود والمشغّلات التي لا يعبّر عنها Prisma.
 * لا تعدّل عنصراً طُبّق على قاعدة حقيقية، بل أضف عنصراً جديداً في آخر القائمة. اختبار schema يكشف أي فرق عن schema.prisma.
 */
export const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: "0001_init",
    sql: `
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "office_id" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "users_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT users_partner_has_office CHECK (("role" = 'partner') = ("office_id" IS NOT NULL))
);
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "user_id" TEXT,
    "request_id" TEXT,
    "expires_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "sessions_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT sessions_one_owner CHECK (("role" = 'client' AND "request_id" IS NOT NULL AND "user_id" IS NULL) OR ("role" <> 'client' AND "user_id" IS NOT NULL AND "request_id" IS NULL))
);
CREATE TABLE "rate_limits" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "count" INTEGER NOT NULL DEFAULT 0,
    "reset_at" DATETIME NOT NULL
);
CREATE TABLE "audit_log" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "data" JSONB,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE TABLE "regions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "cities" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "region_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "cities_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "areas" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "city_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "areas_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "currencies" (
    "code" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "is_base" BOOLEAN NOT NULL DEFAULT false,
    "rate_to_base" DECIMAL NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT currencies_lyd_base CHECK ("is_base" = ("code" = 'LYD') AND "rate_to_base" > 0 AND ("code" <> 'LYD' OR ("rate_to_base" = 1 AND "active")))
);
CREATE TABLE "fx_rates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "currency" TEXT NOT NULL,
    "rate" DECIMAL NOT NULL,
    "set_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "fx_rates_currency_fkey" FOREIGN KEY ("currency") REFERENCES "currencies" ("code") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "amenities" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "settings" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" JSONB NOT NULL,
    "updated_at" DATETIME NOT NULL
);
CREATE TABLE "offices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "contact_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "offices_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "office_areas" (
    "office_id" TEXT NOT NULL,
    "area_id" TEXT NOT NULL,
    PRIMARY KEY ("office_id", "area_id"),
    CONSTRAINT "office_areas_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "office_areas_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "code_sequences" (
    "prefix" TEXT NOT NULL PRIMARY KEY,
    "last" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "properties" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "office_id" TEXT,
    "created_by_id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "area_id" TEXT NOT NULL,
    "price" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "fx_rate_snapshot" DECIMAL NOT NULL,
    "size" INTEGER NOT NULL,
    "rooms" INTEGER,
    "bathrooms" INTEGER,
    "floor" INTEGER,
    "furnished" BOOLEAN,
    "rent_payment" TEXT,
    "lease_months" INTEGER,
    "legal_status" TEXT,
    "highlights" TEXT,
    "description" TEXT,
    "exact_address_secret" TEXT,
    "owner_contact_secret" TEXT,
    "status" TEXT NOT NULL DEFAULT 'internal_matching',
    "reviewed_at" DATETIME,
    "last_availability_confirmed_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "properties_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "properties_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "properties_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "properties_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT properties_positive CHECK ("price" > 0 AND "size" > 0 AND "fx_rate_snapshot" > 0),
    CONSTRAINT properties_rent_terms CHECK (("purpose" = 'rent' OR ("furnished" IS NULL AND "rent_payment" IS NULL AND "lease_months" IS NULL)) AND ("lease_months" IS NULL OR "lease_months" > 0))
);
CREATE TABLE "property_amenities" (
    "property_id" TEXT NOT NULL,
    "amenity_key" TEXT NOT NULL,
    PRIMARY KEY ("property_id", "amenity_key"),
    CONSTRAINT "property_amenities_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "property_amenities_amenity_key_fkey" FOREIGN KEY ("amenity_key") REFERENCES "amenities" ("key") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "property_images" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "property_id" TEXT NOT NULL,
    "original" TEXT NOT NULL,
    "watermarked" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "property_images_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "buyers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now'))
);
CREATE TABLE "buyer_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tracking_code" TEXT NOT NULL,
    "tracking_token" TEXT NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "type" TEXT,
    "alt_types" JSONB NOT NULL DEFAULT [],
    "city_id" TEXT,
    "area_id" TEXT,
    "budget_max" DECIMAL,
    "budget_period" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'LYD',
    "fx_rate_snapshot" DECIMAL NOT NULL DEFAULT 1,
    "size_min" INTEGER,
    "size_max" INTEGER,
    "floor_min" INTEGER,
    "floor_max" INTEGER,
    "furnished" BOOLEAN,
    "rent_payment" TEXT,
    "lease_months" INTEGER,
    "legal_status" TEXT,
    "legal_level" TEXT,
    "notes" TEXT,
    "admin_notes" TEXT,
    "source" TEXT NOT NULL DEFAULT 'web',
    "meta_lead_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "seriousness" TEXT,
    "lost_reason" TEXT,
    "first_contact_at" DATETIME,
    "searching_at" DATETIME,
    "first_offer_at" DATETIME,
    "closed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "buyer_requests_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "buyers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "buyer_requests_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "buyer_requests_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT buyer_requests_ranges CHECK (("budget_max" IS NULL OR "budget_max" > 0) AND "fx_rate_snapshot" > 0 AND ("size_min" IS NULL OR "size_max" IS NULL OR "size_min" <= "size_max") AND ("floor_min" IS NULL OR "floor_max" IS NULL OR "floor_min" <= "floor_max")),
    CONSTRAINT buyer_requests_rent_terms CHECK (("purpose" = 'rent' OR ("furnished" IS NULL AND "rent_payment" IS NULL AND "lease_months" IS NULL)) AND ("lease_months" IS NULL OR "lease_months" > 0)),
    CONSTRAINT buyer_requests_alt_types CHECK (json_type("alt_types") = 'array' AND json_array_length("alt_types") <= 3),
    CONSTRAINT buyer_requests_budget_period CHECK ("purpose" = 'rent' OR "budget_period" IS NULL),
    CONSTRAINT buyer_requests_token_length CHECK (length("tracking_token") >= 32)
);
CREATE TABLE "request_alt_areas" (
    "request_id" TEXT NOT NULL,
    "area_id" TEXT NOT NULL,
    PRIMARY KEY ("request_id", "area_id"),
    CONSTRAINT "request_alt_areas_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "request_alt_areas_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "request_amenities" (
    "request_id" TEXT NOT NULL,
    "amenity_key" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    PRIMARY KEY ("request_id", "amenity_key"),
    CONSTRAINT "request_amenities_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "request_amenities_amenity_key_fkey" FOREIGN KEY ("amenity_key") REFERENCES "amenities" ("key") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "request_suggestions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "request_id" TEXT NOT NULL,
    "property_id" TEXT NOT NULL,
    "office_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "request_suggestions_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "request_suggestions_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "request_suggestions_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "dispatch_batches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "request_id" TEXT NOT NULL,
    "sent_by_id" TEXT NOT NULL,
    "note" TEXT,
    "pdf_path" TEXT,
    "sent_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "dispatch_batches_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "dispatch_batches_sent_by_id_fkey" FOREIGN KEY ("sent_by_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "dispatch_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batch_id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "property_id" TEXT NOT NULL,
    "match_score" INTEGER NOT NULL,
    "match_diff" JSONB,
    "price_snapshot" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "fx_rate_snapshot" DECIMAL NOT NULL,
    "is_repeat" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    "response" TEXT NOT NULL DEFAULT 'pending',
    "reject_reason" TEXT,
    "responded_at" DATETIME,
    CONSTRAINT "dispatch_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "dispatch_batches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "dispatch_items_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "dispatch_items_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT dispatch_items_score_range CHECK ("match_score" BETWEEN 0 AND 100)
);
CREATE TABLE "viewings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "request_id" TEXT NOT NULL,
    "property_id" TEXT NOT NULL,
    "scheduled_at" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "note" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "viewings_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "viewings_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "partners" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "share_percent" DECIMAL NOT NULL,
    "user_id" TEXT,
    "account_id" TEXT NOT NULL,
    CONSTRAINT "partners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "partners_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT partners_share_range CHECK ("share_percent" > 0 AND "share_percent" <= 100)
);
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "parent_id" TEXT,
    "postable" BOOLEAN NOT NULL DEFAULT true,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "is_cash" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "accounts_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE TABLE "journal_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" INTEGER NOT NULL,
    "date" DATETIME NOT NULL,
    "description" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "reversal_of_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "journal_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_entries_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE TABLE "journal_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entry_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "fx_rate_snapshot" DECIMAL NOT NULL,
    "debit" DECIMAL NOT NULL DEFAULT 0,
    "credit" DECIMAL NOT NULL DEFAULT 0,
    "debit_base" DECIMAL NOT NULL DEFAULT 0,
    "credit_base" DECIMAL NOT NULL DEFAULT 0,
    "memo" TEXT,
    CONSTRAINT "journal_lines_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT journal_lines_one_side CHECK ("debit" >= 0 AND "credit" >= 0 AND "debit_base" >= 0 AND "credit_base" >= 0 AND NOT ("debit_base" > 0 AND "credit_base" > 0))
);
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "deal_amount" DECIMAL,
    "commission_pct" DECIMAL,
    "commission_months" DECIMAL,
    "partner_agency_commission_share" DECIMAL NOT NULL DEFAULT 0,
    "partner_office_id" TEXT,
    "deduct_from_commission" BOOLEAN NOT NULL DEFAULT true,
    "applied_to_id" TEXT,
    "fee_entry_id" TEXT,
    "amount" DECIMAL NOT NULL,
    "paid" DECIMAL NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "fx_rate_snapshot" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'issued',
    "fee_state" TEXT,
    "entry_id" TEXT NOT NULL,
    "issued_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "invoices_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "invoices_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "invoices_partner_office_id_fkey" FOREIGN KEY ("partner_office_id") REFERENCES "offices" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "invoices_applied_to_id_fkey" FOREIGN KEY ("applied_to_id") REFERENCES "invoices" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "invoices_fee_entry_id_fkey" FOREIGN KEY ("fee_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT invoices_paid_range CHECK ("paid" >= 0 AND "paid" <= "amount" AND "amount" > 0),
    CONSTRAINT invoices_commission_range CHECK ("type" <> 'commission' OR ("deal_amount" IS NOT NULL AND "deal_amount" > 0 AND (("commission_pct" IS NOT NULL AND "commission_pct" BETWEEN 1 AND 3 AND "commission_months" IS NULL) OR ("commission_months" IS NOT NULL AND "commission_months" > 0 AND "commission_months" <= 2 AND "commission_pct" IS NULL)))),
    CONSTRAINT invoices_partner_share_range CHECK ("partner_agency_commission_share" >= 0 AND "partner_agency_commission_share" <= "amount" AND ("type" = 'commission' OR "partner_agency_commission_share" = 0))
);
CREATE TABLE "vouchers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "party" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "fx_rate_snapshot" DECIMAL NOT NULL,
    "cash_account_id" TEXT NOT NULL,
    "counter_account_id" TEXT NOT NULL,
    "invoice_id" TEXT,
    "entry_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "vouchers_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "vouchers_counter_account_id_fkey" FOREIGN KEY ("counter_account_id") REFERENCES "accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "vouchers_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "vouchers_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT vouchers_positive CHECK ("amount" > 0)
);
CREATE TABLE "settlements" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "period_end" DATETIME NOT NULL,
    "net_base" DECIMAL NOT NULL,
    "reserve_percent" DECIMAL NOT NULL DEFAULT 0,
    "reserve_base" DECIMAL NOT NULL DEFAULT 0,
    "distributed_base" DECIMAL NOT NULL,
    "cash_available_base" DECIMAL,
    "entry_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    CONSTRAINT "settlements_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT settlements_within_cash CHECK ("cash_available_base" IS NULL OR "distributed_base" <= 0 OR "distributed_base" <= "cash_available_base")
);
CREATE TABLE "settlement_shares" (
    "settlement_id" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "percent" DECIMAL NOT NULL,
    "amount" DECIMAL NOT NULL,
    PRIMARY KEY ("settlement_id", "partner_id"),
    CONSTRAINT "settlement_shares_settlement_id_fkey" FOREIGN KEY ("settlement_id") REFERENCES "settlements" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "settlement_shares_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "dedupe_key" TEXT,
    "read_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now'))
);
CREATE TABLE "whatsapp_messages_log" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "request_id" TEXT,
    "phone" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "wa_message_id" TEXT,
    "error" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')),
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "whatsapp_messages_log_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "buyer_requests" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE TABLE "meta_events_log" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "event_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now'))
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");
CREATE INDEX "audit_log_entity_entity_id_idx" ON "audit_log"("entity", "entity_id");
CREATE UNIQUE INDEX "regions_name_key" ON "regions"("name");
CREATE UNIQUE INDEX "cities_name_key" ON "cities"("name");
CREATE INDEX "cities_region_id_idx" ON "cities"("region_id");
CREATE UNIQUE INDEX "areas_city_id_name_key" ON "areas"("city_id", "name");
CREATE UNIQUE INDEX "properties_code_key" ON "properties"("code");
CREATE INDEX "properties_status_purpose_city_id_type_idx" ON "properties"("status", "purpose", "city_id", "type");
CREATE INDEX "properties_office_id_idx" ON "properties"("office_id");
CREATE INDEX "properties_area_id_idx" ON "properties"("area_id");
CREATE INDEX "property_images_property_id_idx" ON "property_images"("property_id");
CREATE UNIQUE INDEX "buyers_phone_key" ON "buyers"("phone");
CREATE UNIQUE INDEX "buyer_requests_tracking_code_key" ON "buyer_requests"("tracking_code");
CREATE UNIQUE INDEX "buyer_requests_tracking_token_key" ON "buyer_requests"("tracking_token");
CREATE UNIQUE INDEX "buyer_requests_meta_lead_id_key" ON "buyer_requests"("meta_lead_id");
CREATE INDEX "buyer_requests_status_created_at_idx" ON "buyer_requests"("status", "created_at");
CREATE INDEX "buyer_requests_buyer_id_idx" ON "buyer_requests"("buyer_id");
CREATE INDEX "buyer_requests_area_id_idx" ON "buyer_requests"("area_id");
CREATE UNIQUE INDEX "request_suggestions_request_id_property_id_key" ON "request_suggestions"("request_id", "property_id");
CREATE INDEX "dispatch_batches_request_id_idx" ON "dispatch_batches"("request_id");
CREATE INDEX "dispatch_items_request_id_property_id_idx" ON "dispatch_items"("request_id", "property_id");
CREATE INDEX "dispatch_items_property_id_idx" ON "dispatch_items"("property_id");
CREATE UNIQUE INDEX "dispatch_items_batch_id_property_id_key" ON "dispatch_items"("batch_id", "property_id");
CREATE INDEX "viewings_status_scheduled_at_idx" ON "viewings"("status", "scheduled_at");
CREATE INDEX "viewings_request_id_idx" ON "viewings"("request_id");
CREATE INDEX "viewings_property_id_idx" ON "viewings"("property_id");
CREATE UNIQUE INDEX "partners_name_key" ON "partners"("name");
CREATE UNIQUE INDEX "partners_user_id_key" ON "partners"("user_id");
CREATE UNIQUE INDEX "partners_account_id_key" ON "partners"("account_id");
CREATE UNIQUE INDEX "accounts_code_key" ON "accounts"("code");
CREATE UNIQUE INDEX "journal_entries_number_key" ON "journal_entries"("number");
CREATE UNIQUE INDEX "journal_entries_reversal_of_id_key" ON "journal_entries"("reversal_of_id");
CREATE INDEX "journal_entries_date_idx" ON "journal_entries"("date");
CREATE INDEX "journal_lines_account_id_idx" ON "journal_lines"("account_id");
CREATE INDEX "journal_lines_entry_id_idx" ON "journal_lines"("entry_id");
CREATE UNIQUE INDEX "invoices_number_key" ON "invoices"("number");
CREATE UNIQUE INDEX "invoices_fee_entry_id_key" ON "invoices"("fee_entry_id");
CREATE UNIQUE INDEX "invoices_entry_id_key" ON "invoices"("entry_id");
CREATE INDEX "invoices_request_id_idx" ON "invoices"("request_id");
CREATE UNIQUE INDEX "vouchers_number_key" ON "vouchers"("number");
CREATE UNIQUE INDEX "vouchers_entry_id_key" ON "vouchers"("entry_id");
CREATE UNIQUE INDEX "settlements_entry_id_key" ON "settlements"("entry_id");
CREATE INDEX "settlements_period_end_idx" ON "settlements"("period_end");
CREATE UNIQUE INDEX "notifications_dedupe_key_key" ON "notifications"("dedupe_key");
CREATE INDEX "notifications_read_at_created_at_idx" ON "notifications"("read_at", "created_at");
CREATE UNIQUE INDEX "whatsapp_messages_log_wa_message_id_key" ON "whatsapp_messages_log"("wa_message_id");
CREATE INDEX "whatsapp_messages_log_request_id_idx" ON "whatsapp_messages_log"("request_id");
CREATE UNIQUE INDEX "meta_events_log_name_event_id_key" ON "meta_events_log"("name", "event_id");

-- توازن القيد عند إتمام المعاملة: لا مشغّلات مؤجلة في SQLite، فيقوم مقامها مفتاح أجنبي مؤجل.
-- القيد غير المتوازن له سطر في unbalanced_entries يشير إلى جدول فارغ دائماً، فلا يُقبل COMMIT ما دام السطر موجوداً.
CREATE TABLE "always_empty" ("id" TEXT NOT NULL PRIMARY KEY, CONSTRAINT "always_empty" CHECK (0));
CREATE TABLE "unbalanced_entries" (
    "entry_id" TEXT NOT NULL PRIMARY KEY,
    "guard" TEXT NOT NULL DEFAULT 'UNBALANCED_ENTRY' CHECK ("guard" = 'UNBALANCED_ENTRY') REFERENCES "always_empty" ("id") DEFERRABLE INITIALLY DEFERRED
);
CREATE TRIGGER "journal_entries_not_empty" AFTER INSERT ON "journal_entries"
BEGIN INSERT INTO "unbalanced_entries" ("entry_id") VALUES (NEW."id"); END;
CREATE TRIGGER "journal_lines_balance" AFTER INSERT ON "journal_lines"
BEGIN
  DELETE FROM "unbalanced_entries" WHERE "entry_id" = NEW."entry_id";
  INSERT INTO "unbalanced_entries" ("entry_id") SELECT NEW."entry_id" FROM "journal_lines" WHERE "entry_id" = NEW."entry_id"
    GROUP BY "entry_id" HAVING count(*) < 2 OR sum(CAST(round("debit_base" * 1000) AS INTEGER)) <> sum(CAST(round("credit_base" * 1000) AS INTEGER));
END;

CREATE TRIGGER "journal_lines_no_update" BEFORE UPDATE ON "journal_lines"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: UPDATE on journal_lines'); END;
CREATE TRIGGER "journal_lines_no_delete" BEFORE DELETE ON "journal_lines"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: DELETE on journal_lines'); END;
CREATE TRIGGER "journal_entries_no_update" BEFORE UPDATE ON "journal_entries"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: UPDATE on journal_entries'); END;
CREATE TRIGGER "journal_entries_no_delete" BEFORE DELETE ON "journal_entries"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: DELETE on journal_entries'); END;
CREATE TRIGGER "dispatch_batches_no_delete" BEFORE DELETE ON "dispatch_batches"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: DELETE on dispatch_batches'); END;
CREATE TRIGGER "dispatch_items_no_delete" BEFORE DELETE ON "dispatch_items"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: DELETE on dispatch_items'); END;
CREATE TRIGGER "currencies_no_delete" BEFORE DELETE ON "currencies"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: DELETE on currencies'); END;
CREATE TRIGGER "dispatch_items_frozen" BEFORE UPDATE ON "dispatch_items" WHEN 
  OLD."id" IS NOT NEW."id" OR OLD."batch_id" IS NOT NEW."batch_id" OR OLD."request_id" IS NOT NEW."request_id" OR OLD."property_id" IS NOT NEW."property_id" OR OLD."match_score" IS NOT NEW."match_score" OR OLD."match_diff" IS NOT NEW."match_diff" OR OLD."price_snapshot" IS NOT NEW."price_snapshot" OR OLD."currency" IS NOT NEW."currency" OR OLD."fx_rate_snapshot" IS NOT NEW."fx_rate_snapshot" OR OLD."is_repeat" IS NOT NEW."is_repeat" OR OLD."sent_at" IS NOT NEW."sent_at"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: UPDATE on dispatch_items'); END;
CREATE TRIGGER "dispatch_batches_frozen" BEFORE UPDATE ON "dispatch_batches" WHEN 
  OLD."id" IS NOT NEW."id" OR OLD."request_id" IS NOT NEW."request_id" OR OLD."sent_by_id" IS NOT NEW."sent_by_id" OR OLD."sent_at" IS NOT NEW."sent_at"
BEGIN SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: UPDATE on dispatch_batches'); END;
CREATE TRIGGER "properties_office_hidden" BEFORE INSERT ON "properties" WHEN NEW."office_id" IS NOT NULL AND NEW."status" <> 'internal_matching'
BEGIN SELECT RAISE(ABORT, 'OFFICE_PROPERTY_MUST_START_HIDDEN'); END;
CREATE TRIGGER "properties_currency_insert" BEFORE INSERT ON "properties" WHEN NOT EXISTS (SELECT 1 FROM "currencies" WHERE "code" = NEW."currency")
BEGIN SELECT RAISE(ABORT, 'UNKNOWN_CURRENCY'); END;
CREATE TRIGGER "properties_currency_update" BEFORE UPDATE OF "currency" ON "properties" WHEN NOT EXISTS (SELECT 1 FROM "currencies" WHERE "code" = NEW."currency")
BEGIN SELECT RAISE(ABORT, 'UNKNOWN_CURRENCY'); END;
CREATE TRIGGER "properties_area_in_city_insert" BEFORE INSERT ON "properties" WHEN NEW."area_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "areas" WHERE "id" = NEW."area_id" AND "city_id" IS NEW."city_id")
BEGIN SELECT RAISE(ABORT, 'AREA_NOT_IN_CITY'); END;
CREATE TRIGGER "properties_area_in_city_update" BEFORE UPDATE OF "area_id", "city_id" ON "properties" WHEN NEW."area_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "areas" WHERE "id" = NEW."area_id" AND "city_id" IS NEW."city_id")
BEGIN SELECT RAISE(ABORT, 'AREA_NOT_IN_CITY'); END;
CREATE TRIGGER "buyer_requests_currency_insert" BEFORE INSERT ON "buyer_requests" WHEN NOT EXISTS (SELECT 1 FROM "currencies" WHERE "code" = NEW."currency")
BEGIN SELECT RAISE(ABORT, 'UNKNOWN_CURRENCY'); END;
CREATE TRIGGER "buyer_requests_currency_update" BEFORE UPDATE OF "currency" ON "buyer_requests" WHEN NOT EXISTS (SELECT 1 FROM "currencies" WHERE "code" = NEW."currency")
BEGIN SELECT RAISE(ABORT, 'UNKNOWN_CURRENCY'); END;
CREATE TRIGGER "buyer_requests_area_in_city_insert" BEFORE INSERT ON "buyer_requests" WHEN NEW."area_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "areas" WHERE "id" = NEW."area_id" AND "city_id" IS NEW."city_id")
BEGIN SELECT RAISE(ABORT, 'AREA_NOT_IN_CITY'); END;
CREATE TRIGGER "buyer_requests_area_in_city_update" BEFORE UPDATE OF "area_id", "city_id" ON "buyer_requests" WHEN NEW."area_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "areas" WHERE "id" = NEW."area_id" AND "city_id" IS NEW."city_id")
BEGIN SELECT RAISE(ABORT, 'AREA_NOT_IN_CITY'); END;
CREATE TRIGGER "journal_lines_currency_insert" BEFORE INSERT ON "journal_lines" WHEN NOT EXISTS (SELECT 1 FROM "currencies" WHERE "code" = NEW."currency")
BEGIN SELECT RAISE(ABORT, 'UNKNOWN_CURRENCY'); END;
`,
  },
];
