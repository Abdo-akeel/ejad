-- أنواع إضافية، وأكثر من نوع في الطلب الواحد، وشروط الإيجار. إضافات فقط، ولا تمس السجلات القديمة.
ALTER TYPE "PropertyType" ADD VALUE 'showroom' AFTER 'shop';
ALTER TYPE "PropertyType" ADD VALUE 'hangar' AFTER 'warehouse';
ALTER TYPE "PropertyType" ADD VALUE 'rest_house' AFTER 'farm';

CREATE TYPE "RentPayment" AS ENUM ('monthly', 'quarterly', 'semiannual', 'annual');

ALTER TABLE "properties"
  ADD COLUMN "furnished" BOOLEAN,
  ADD COLUMN "rent_payment" "RentPayment",
  ADD COLUMN "lease_months" INTEGER;
ALTER TABLE "buyer_requests"
  ADD COLUMN "alt_types" "PropertyType"[] DEFAULT ARRAY[]::"PropertyType"[],
  ADD COLUMN "furnished" BOOLEAN,
  ADD COLUMN "rent_payment" "RentPayment",
  ADD COLUMN "lease_months" INTEGER;

ALTER TABLE "properties" ADD CONSTRAINT "properties_rent_terms" CHECK (
  ("purpose" = 'rent' OR ("furnished" IS NULL AND "rent_payment" IS NULL AND "lease_months" IS NULL)) AND ("lease_months" IS NULL OR "lease_months" > 0)
);
ALTER TABLE "buyer_requests" ADD CONSTRAINT "buyer_requests_rent_terms" CHECK (
  ("purpose" = 'rent' OR ("furnished" IS NULL AND "rent_payment" IS NULL AND "lease_months" IS NULL)) AND ("lease_months" IS NULL OR "lease_months" > 0)
);
ALTER TABLE "buyer_requests" ADD CONSTRAINT "buyer_requests_alt_types" CHECK (cardinality("alt_types") <= 3);
