-- ليبيا كلها مقسمة: منطقة (regions) ← مدينة (cities) ← حي (areas)
CREATE TABLE "regions" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "regions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "regions_name_key" ON "regions"("name");

INSERT INTO "regions" ("id", "name", "sort") VALUES
  ('region_west', 'المنطقة الغربية', 0),
  ('region_nafusa', 'الجبل الغربي', 1),
  ('region_central', 'المنطقة الوسطى', 2),
  ('region_east', 'المنطقة الشرقية', 3),
  ('region_south', 'المنطقة الجنوبية', 4);

-- المدن المسجلة قبل هذا التقسيم: مصراتة في الوسطى، والباقي في الغربية
ALTER TABLE "cities" ADD COLUMN "region_id" TEXT;
UPDATE "cities" SET "region_id" = CASE WHEN "name" = 'مصراتة' THEN 'region_central' ELSE 'region_west' END;
ALTER TABLE "cities" ALTER COLUMN "region_id" SET NOT NULL;
ALTER TABLE "cities" ADD CONSTRAINT "cities_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- فهارس لمفاتيح الربط التي تُقرأ في كل صفحة تقريباً
CREATE INDEX "buyer_requests_buyer_id_idx" ON "buyer_requests"("buyer_id");
CREATE INDEX "buyer_requests_area_id_idx" ON "buyer_requests"("area_id");
CREATE INDEX "cities_region_id_idx" ON "cities"("region_id");
CREATE INDEX "dispatch_batches_request_id_idx" ON "dispatch_batches"("request_id");
CREATE INDEX "dispatch_items_property_id_idx" ON "dispatch_items"("property_id");
CREATE INDEX "invoices_request_id_idx" ON "invoices"("request_id");
CREATE INDEX "properties_office_id_idx" ON "properties"("office_id");
CREATE INDEX "properties_area_id_idx" ON "properties"("area_id");
CREATE INDEX "property_images_property_id_idx" ON "property_images"("property_id");
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");
CREATE INDEX "viewings_status_scheduled_at_idx" ON "viewings"("status", "scheduled_at");
CREATE INDEX "viewings_request_id_idx" ON "viewings"("request_id");
CREATE INDEX "viewings_property_id_idx" ON "viewings"("property_id");
CREATE INDEX "whatsapp_messages_log_request_id_idx" ON "whatsapp_messages_log"("request_id");
