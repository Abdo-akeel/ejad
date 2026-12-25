import { notFound } from "next/navigation";
import { Gallery, Price, propertyTitle, PropertySpecs } from "@/components/property-view";
import { Back, Badge, Card, Num, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { partnerProperty } from "@/server/dto";
import { PROPERTY_STATUS } from "@/lib/labels";

export default async function PartnerPropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireRole("partner");
  const p = await partnerProperty(s.officeId, (await params).id);
  if (!p) notFound();
  return (
    <div className="max-w-3xl">
      <Back href="/partner">عقاراتي</Back>
      <PageHead title={propertyTitle(p)} sub={<><Num>{p.code}</Num>، {p.city}، {p.area}</>}>
        <Badge>{PROPERTY_STATUS[p.status]}</Badge>
      </PageHead>
      <div className="grid gap-5">
        <Gallery ids={p.images} alt={propertyTitle(p)} />
        <Card title={<Price p={p} />}>
          <PropertySpecs p={p} />
        </Card>
        <Card title="بياناتك السرية" className="bg-warm!">
          <p className="mb-3 text-sm text-muted">تراها أنت وإدارة إيجاد فقط.</p>
          <p className="whitespace-pre-line">
            <b>العنوان:</b> {p.address ?? "غير مسجل"}
          </p>
          <p className="whitespace-pre-line">
            <b>المالك:</b> {p.owner ?? "غير مسجل"}
          </p>
        </Card>
      </div>
    </div>
  );
}
