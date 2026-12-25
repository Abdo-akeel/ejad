import { Badge, Empty, Num, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { partnerViewings } from "@/server/dto";
import { fmtDateTime } from "@/lib/format";
import { TYPE, VIEWING } from "@/lib/labels";

export default async function PartnerViewings() {
  const s = await requireRole("partner");
  const rows = await partnerViewings(s.officeId);
  return (
    <>
      <PageHead title="المعاينات" sub="المواعيد المؤكدة لعقاراتك." />
      {!rows.length ? (
        <Empty title="لا مواعيد مؤكدة" />
      ) : (
        <ul className="divide-y divide-sand rounded-(--radius-card) border border-sand">
          {rows.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <b>{v.scheduledAt && fmtDateTime(v.scheduledAt)}</b>
                <p className="text-muted">
                  <Num>{v.property.code}</Num>، {TYPE[v.property.type]}، {v.property.area.name}
                </p>
              </div>
              <Badge tone={v.status === "confirmed" ? "olive" : "plain"}>{VIEWING[v.status]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
