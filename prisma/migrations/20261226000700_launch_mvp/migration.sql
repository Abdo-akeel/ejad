-- إطلاق طرابلس: تعطيل بقية المدن مؤقتاً، وتصنيف الطلب، وموافقة المالك، ورابط متابعة آمن، ومحاسبة الأمانات والاحتياطي وحصة المكتب.

-- المدن الأخرى تبقى بسجلاتها وأحيائها، وتُفعّل من /admin/settings. القاعدة الجديدة يؤسسها prisma/seed.ts بالحالة نفسها
UPDATE "cities" SET "active" = false WHERE "name" <> 'طرابلس';

CREATE TYPE "RequestSeriousness" AS ENUM ('a', 'b', 'c');
CREATE TYPE "BudgetPeriod" AS ENUM ('monthly', 'annual');
ALTER TYPE "ViewingStatus" ADD VALUE 'awaiting_owner_approval' AFTER 'requested';

ALTER TABLE "properties" RENAME COLUMN "last_confirmed_at" TO "last_availability_confirmed_at";

-- الطلبات السابقة تأخذ رمزاً عشوائياً بطول 244 بت
ALTER TABLE "buyer_requests"
  ADD COLUMN "seriousness" "RequestSeriousness",
  ADD COLUMN "budget_period" "BudgetPeriod",
  ADD COLUMN "tracking_token" TEXT;
UPDATE "buyer_requests" SET "tracking_token" = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
ALTER TABLE "buyer_requests" ALTER COLUMN "tracking_token" SET NOT NULL;
CREATE UNIQUE INDEX "buyer_requests_tracking_token_key" ON "buyer_requests"("tracking_token");
ALTER TABLE "buyer_requests" ADD CONSTRAINT "buyer_requests_budget_period" CHECK ("purpose" = 'rent' OR "budget_period" IS NULL);
ALTER TABLE "buyer_requests" ADD CONSTRAINT "buyer_requests_token_length" CHECK (length("tracking_token") >= 32);

-- وصف الفروق جزء من سجل الإرسال، فيُجمّد معه
ALTER TABLE "dispatch_items" ADD COLUMN "match_diff" JSONB;
DROP TRIGGER "dispatch_items_frozen" ON "dispatch_items";
CREATE TRIGGER "dispatch_items_frozen" BEFORE UPDATE ON "dispatch_items"
  FOR EACH ROW WHEN (
    (OLD."batch_id", OLD."request_id", OLD."property_id", OLD."match_score", OLD."match_diff", OLD."price_snapshot",
     OLD."currency", OLD."fx_rate_snapshot", OLD."is_repeat", OLD."sent_at")
    IS DISTINCT FROM
    (NEW."batch_id", NEW."request_id", NEW."property_id", NEW."match_score", NEW."match_diff", NEW."price_snapshot",
     NEW."currency", NEW."fx_rate_snapshot", NEW."is_repeat", NEW."sent_at")
  ) EXECUTE FUNCTION ejad_immutable();

ALTER TABLE "invoices"
  ADD COLUMN "commission_months" DECIMAL(4,2),
  ADD COLUMN "partner_agency_commission_share" DECIMAL(18,3) NOT NULL DEFAULT 0,
  ADD COLUMN "partner_office_id" TEXT,
  ADD COLUMN "deduct_from_commission" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "applied_to_id" TEXT,
  ADD COLUMN "fee_entry_id" TEXT;
CREATE UNIQUE INDEX "invoices_fee_entry_id_key" ON "invoices"("fee_entry_id");
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_partner_office_id_fkey" FOREIGN KEY ("partner_office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_applied_to_id_fkey" FOREIGN KEY ("applied_to_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_fee_entry_id_fkey" FOREIGN KEY ("fee_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
UPDATE "invoices" f SET "applied_to_id" = c."id" FROM "invoices" c
  WHERE f."type" = 'search_fee' AND f."fee_state" = 'deducted' AND c."type" = 'commission' AND c."status" <> 'void' AND c."request_id" = f."request_id";

-- البيع بنسبة من 1% إلى 3%، والإيجار بعدد أشهر حتى شهرين. واحد منهما فقط
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_commission_range";
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_commission_range" CHECK (
  "type" <> 'commission' OR ("deal_amount" > 0 AND (
    ("commission_pct" IS NOT NULL AND "commission_pct" BETWEEN 1 AND 3 AND "commission_months" IS NULL)
    OR ("commission_months" IS NOT NULL AND "commission_months" > 0 AND "commission_months" <= 2 AND "commission_pct" IS NULL)
  ))
);
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_partner_share_range" CHECK (
  "partner_agency_commission_share" >= 0 AND "partner_agency_commission_share" <= "amount"
  AND ("type" = 'commission' OR "partner_agency_commission_share" = 0)
);

-- التوزيع صار بمبلغ محدد، وقد يتكرر في اليوم نفسه حين يكون إقفال الفترات معطلاً
DROP INDEX "settlements_period_end_key";
CREATE INDEX "settlements_period_end_idx" ON "settlements"("period_end");
ALTER TABLE "settlements"
  ADD COLUMN "reserve_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "reserve_base" DECIMAL(18,3) NOT NULL DEFAULT 0,
  ADD COLUMN "distributed_base" DECIMAL(18,3),
  ADD COLUMN "cash_available_base" DECIMAL(18,3);
UPDATE "settlements" SET "distributed_base" = "net_base";
ALTER TABLE "settlements" ALTER COLUMN "distributed_base" SET NOT NULL;
-- الأرباح لا تُوزّع فوق الكاش المتاح. الخسارة (رقم سالب) لا تحتاج كاشاً
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_within_cash" CHECK (
  "cash_available_base" IS NULL OR "distributed_base" <= 0 OR "distributed_base" <= "cash_available_base"
);

-- حسابات القاعدة القائمة. القاعدة الجديدة يؤسسها prisma/seed.ts
UPDATE "accounts" SET "name" = 'أمانات العملاء (رسوم البحث)' WHERE "code" = '2100';
UPDATE "accounts" SET "system" = true, "active" = true WHERE "code" IN ('2200', '5100');
INSERT INTO "accounts" ("id", "code", "name", "type", "parent_id", "postable", "system", "is_cash", "active")
  SELECT gen_random_uuid()::text, v.code, v.name, 'equity', p."id", true, true, false, true
  FROM "accounts" p, (VALUES ('3800', 'أرباح غير موزعة'), ('3900', 'احتياطي التشغيل والإعلانات')) AS v(code, name)
  WHERE p."code" = '3000'
  ON CONFLICT ("code") DO NOTHING;
