import Link from "next/link";
import { partnerArchive, partnerConfirm } from "@/app/actions/partner";
import { ActionForm } from "@/components/form";
import { PropertyCard } from "@/components/property-view";
import { Badge, Empty, Num, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { partnerProperties } from "@/server/dto";
import { ago } from "@/lib/format";
import { PROPERTY_STATUS } from "@/lib/labels";

export default async function PartnerHome() {
  const s = await requireRole("partner");
  const rows = await partnerProperties(s.officeId);
  const add = (
    <Link href="/partner/properties/new" className="btn btn-primary">
      إضافة عقار
    </Link>
  );
  return (
    <>
      <PageHead title="عقاراتي" sub="أكّد التوفر دورياً حتى نستمر في ترشيح عقاراتك.">
        {rows.length > 0 && add}
      </PageHead>
      {!rows.length ? (
        <Empty title="لم ترفع أي عقار بعد">
          <p className="mb-4">عقاراتك لا تظهر للعموم. نعرضها على العملاء المطابقين فقط.</p>
          {add}
        </Empty>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((p) => {
            const live = p.status === "internal_matching" || p.status === "public";
            return (
              <PropertyCard key={p.id} p={p}>
                <div className="my-1 flex flex-wrap gap-1.5">
                  <Badge tone={p.status === "public" ? "olive" : "sand"}>{PROPERTY_STATUS[p.status]}</Badge>
                  {!p.reviewed && <Badge>بانتظار مراجعة إيجاد</Badge>}
                </div>
                <p className="text-sm text-muted">
                  عُرض <Num>{p.sentCount}</Num> مرة. آخر تأكيد توفر {ago(p.lastAvailabilityConfirmedAt)}.{" "}
                  <Link href={`/partner/properties/${p.id}`} className="link">
                    التفاصيل
                  </Link>
                </p>
                {live && (
                  <div className="mt-2 flex flex-wrap items-start gap-2">
                    <ActionForm action={partnerConfirm.bind(null, p.id)} submit="ما زال متاحاً" pendingText="…" tone="btn-ghost" small className="grid gap-2" />
                    <ActionForm action={partnerArchive.bind(null, p.id)} submit="لم يعد متاحاً" pendingText="…" confirm="تأكيد الأرشفة" tone="btn-ghost" small className="grid gap-2" />
                  </div>
                )}
              </PropertyCard>
            );
          })}
        </div>
      )}
    </>
  );
}
