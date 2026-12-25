-- قواعد لا يعبّر عنها Prisma: توازن القيود، وثبات سجل الإرسال، وإخفاء عقارات المكاتب عند الإدخال.

ALTER TABLE "journal_lines"
  ADD CONSTRAINT "journal_lines_one_side" CHECK (
    "debit" >= 0 AND "credit" >= 0 AND "debit_base" >= 0 AND "credit_base" >= 0
    AND NOT ("debit_base" > 0 AND "credit_base" > 0)
  );

CREATE FUNCTION ejad_check_entry_balance() RETURNS trigger AS $$
DECLARE d numeric; c numeric; n int;
BEGIN
  SELECT COALESCE(SUM("debit_base"),0), COALESCE(SUM("credit_base"),0), COUNT(*)
    INTO d, c, n FROM "journal_lines" WHERE "entry_id" = NEW."entry_id";
  IF n < 2 OR d <> c OR d = 0 THEN
    RAISE EXCEPTION 'UNBALANCED_ENTRY: debit % credit %', d, c;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "journal_lines_balance"
  AFTER INSERT ON "journal_lines" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ejad_check_entry_balance();

CREATE FUNCTION ejad_entry_has_lines() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "journal_lines" WHERE "entry_id" = NEW."id") THEN
    RAISE EXCEPTION 'UNBALANCED_ENTRY: entry without lines';
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "journal_entries_not_empty"
  AFTER INSERT ON "journal_entries" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ejad_entry_has_lines();

CREATE FUNCTION ejad_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_RECORD: % on %', TG_OP, TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "journal_lines_immutable" BEFORE UPDATE OR DELETE ON "journal_lines"
  FOR EACH ROW EXECUTE FUNCTION ejad_immutable();
CREATE TRIGGER "journal_entries_immutable" BEFORE UPDATE OR DELETE ON "journal_entries"
  FOR EACH ROW EXECUTE FUNCTION ejad_immutable();
CREATE TRIGGER "dispatch_batches_no_delete" BEFORE DELETE ON "dispatch_batches"
  FOR EACH ROW EXECUTE FUNCTION ejad_immutable();
CREATE TRIGGER "dispatch_items_no_delete" BEFORE DELETE ON "dispatch_items"
  FOR EACH ROW EXECUTE FUNCTION ejad_immutable();

-- رد العميل وحده يتغير في سجل الإرسال
CREATE TRIGGER "dispatch_items_frozen" BEFORE UPDATE ON "dispatch_items"
  FOR EACH ROW WHEN (
    (OLD."batch_id", OLD."request_id", OLD."property_id", OLD."match_score", OLD."price_snapshot",
     OLD."currency", OLD."fx_rate_snapshot", OLD."is_repeat", OLD."sent_at")
    IS DISTINCT FROM
    (NEW."batch_id", NEW."request_id", NEW."property_id", NEW."match_score", NEW."price_snapshot",
     NEW."currency", NEW."fx_rate_snapshot", NEW."is_repeat", NEW."sent_at")
  ) EXECUTE FUNCTION ejad_immutable();
CREATE TRIGGER "dispatch_batches_frozen" BEFORE UPDATE ON "dispatch_batches"
  FOR EACH ROW WHEN (
    (OLD."request_id", OLD."sent_by_id", OLD."sent_at") IS DISTINCT FROM (NEW."request_id", NEW."sent_by_id", NEW."sent_at")
  ) EXECUTE FUNCTION ejad_immutable();

CREATE FUNCTION ejad_office_property_hidden() RETURNS trigger AS $$
BEGIN
  IF NEW."office_id" IS NOT NULL AND NEW."status" <> 'internal_matching' THEN
    RAISE EXCEPTION 'OFFICE_PROPERTY_MUST_START_HIDDEN';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "properties_office_hidden" BEFORE INSERT ON "properties"
  FOR EACH ROW EXECUTE FUNCTION ejad_office_property_hidden();

ALTER TABLE "partners" ADD CONSTRAINT "partners_share_range" CHECK ("share_percent" > 0 AND "share_percent" <= 100);
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_paid_range" CHECK ("paid" >= 0 AND "paid" <= "amount" AND "amount" > 0);
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_positive" CHECK ("amount" > 0);
