import { partnerAddProperty, partnerUploadPhoto } from "@/app/actions/partner";
import { PropertyForm } from "@/components/property-form";
import { PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { refs } from "@/server/refs";

export default async function NewPartnerProperty() {
  await requireRole("partner");
  return (
    <div className="max-w-2xl">
      <PageHead title="إضافة عقار" sub="يُحفظ مخفياً عن العموم، ونراجعه قبل عرضه على العملاء المطابقين." />
      <PropertyForm refs={await refs()} action={partnerAddProperty} upload={partnerUploadPhoto} />
    </div>
  );
}
