-- قواعد مجال العمل في قاعدة البيانات نفسها، فلا يتجاوزها سكربت أو تعديل يدوي.

ALTER TABLE "properties" ADD CONSTRAINT "properties_positive" CHECK ("price" > 0 AND "size" > 0 AND "fx_rate_snapshot" > 0);
ALTER TABLE "buyer_requests" ADD CONSTRAINT "buyer_requests_ranges" CHECK (
  ("budget_max" IS NULL OR "budget_max" > 0) AND "fx_rate_snapshot" > 0
  AND ("size_min" IS NULL OR "size_max" IS NULL OR "size_min" <= "size_max")
  AND ("floor_min" IS NULL OR "floor_max" IS NULL OR "floor_min" <= "floor_max")
);
ALTER TABLE "dispatch_items" ADD CONSTRAINT "dispatch_items_score_range" CHECK ("match_score" BETWEEN 0 AND 100);
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_commission_range" CHECK (
  "type" <> 'commission' OR ("commission_pct" BETWEEN 1 AND 3 AND "deal_amount" > 0)
);
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_one_owner" CHECK (
  ("role" = 'client' AND "request_id" IS NOT NULL AND "user_id" IS NULL)
  OR ("role" <> 'client' AND "user_id" IS NOT NULL AND "request_id" IS NULL)
);
ALTER TABLE "users" ADD CONSTRAINT "users_partner_has_office" CHECK (("role" = 'partner') = ("office_id" IS NOT NULL));

-- الدينار الليبي هو عملة الأساس الوحيدة، وسعره 1 دائماً
ALTER TABLE "currencies" ADD CONSTRAINT "currencies_lyd_base" CHECK (
  "is_base" = ("code" = 'LYD') AND "rate_to_base" > 0 AND ("code" <> 'LYD' OR ("rate_to_base" = 1 AND "active"))
);

-- كل مبلغ بعملة مسجلة، والعملة تُعطّل ولا تُحذف
CREATE FUNCTION ejad_known_currency() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "currencies" WHERE "code" = NEW."currency") THEN
    RAISE EXCEPTION 'UNKNOWN_CURRENCY: %', NEW."currency";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "properties_currency" BEFORE INSERT OR UPDATE OF "currency" ON "properties" FOR EACH ROW EXECUTE FUNCTION ejad_known_currency();
CREATE TRIGGER "buyer_requests_currency" BEFORE INSERT OR UPDATE OF "currency" ON "buyer_requests" FOR EACH ROW EXECUTE FUNCTION ejad_known_currency();
CREATE TRIGGER "journal_lines_currency" BEFORE INSERT ON "journal_lines" FOR EACH ROW EXECUTE FUNCTION ejad_known_currency();
CREATE TRIGGER "currencies_no_delete" BEFORE DELETE ON "currencies" FOR EACH ROW EXECUTE FUNCTION ejad_immutable();

-- الحي يتبع المدينة المختارة
CREATE FUNCTION ejad_area_in_city() RETURNS trigger AS $$
BEGIN
  IF NEW."area_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "areas" WHERE "id" = NEW."area_id" AND "city_id" = NEW."city_id") THEN
    RAISE EXCEPTION 'AREA_NOT_IN_CITY';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "properties_area_in_city" BEFORE INSERT OR UPDATE OF "area_id", "city_id" ON "properties" FOR EACH ROW EXECUTE FUNCTION ejad_area_in_city();
CREATE TRIGGER "buyer_requests_area_in_city" BEFORE INSERT OR UPDATE OF "area_id", "city_id" ON "buyer_requests" FOR EACH ROW EXECUTE FUNCTION ejad_area_in_city();
