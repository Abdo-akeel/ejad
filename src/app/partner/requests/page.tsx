import { partnerSuggest } from "@/app/actions/partner";
import { ActionForm } from "@/components/form";
import { Card, Empty, Num, PageHead, Select } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { partnerProperties, partnerRequests } from "@/server/dto";
import { ago, money, num } from "@/lib/format";
import { acceptedTypes, budgetText, PURPOSE, rentRows, wantedLabel } from "@/lib/labels";

export default async function PartnerRequests() {
  const s = await requireRole("partner");
  const [rows, mine] = await Promise.all([partnerRequests(s.officeId), partnerProperties(s.officeId)]);
  const live = mine.filter((p) => p.status === "internal_matching" || p.status === "public");
  return (
    <>
      <PageHead title="طلبات في أحيائك" sub="طلبات عملاء بلا أسماء، والميزانية تقريبية. رشّح عقاراً ونتولى نحن التواصل مع العميل." />
      {!rows.length ? (
        <Empty title="لا طلبات في أحيائك الآن">تظهر هنا حين يبدأ البحث لعميل يريد أحد أحياء عملك.</Empty>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {rows.map((r) => {
            const fit = live.filter((p) => p.purpose === r.purpose && (!r.type || acceptedTypes(r).includes(p.type)) && !r.suggested.includes(p.code));
            return (
              <Card key={r.id} title={`${PURPOSE[r.purpose]} ${wantedLabel(r)}`} action={r.since && <span className="text-sm text-muted">{ago(r.since)}</span>}>
                <p>
                  {[r.city, r.area].filter(Boolean).join("، ")}
                  {r.altAreas.length > 0 && <span className="text-muted">، أو {r.altAreas.join("، ")}</span>}
                </p>
                {r.budget && <p className="font-semibold text-olive">في حدود {budgetText({ ...r, budgetMax: r.budget })}</p>}
                {(r.sizeMin || r.sizeMax) && (
                  <p>
                    المساحة {r.sizeMin && <>من <Num>{num(r.sizeMin)}</Num> </>}
                    {r.sizeMax && <>إلى <Num>{num(r.sizeMax)}</Num> </>}م²
                  </p>
                )}
                {rentRows(r, "مدة العقد").map(([k, v]) => (
                  <p key={k}>
                    {k}: {v}
                  </p>
                ))}
                {r.amenities.length > 0 && <p className="text-sm text-muted">{r.amenities.map((a) => `${a.name}${a.level === "mandatory" ? " (إلزامي)" : ""}`).join("، ")}</p>}
                <div className="mt-3 border-t border-sand pt-3">
                  {r.suggested.length > 0 && (
                    <p className="mb-2 text-sm">
                      رشّحت: <Num>{r.suggested.join(", ")}</Num>
                    </p>
                  )}
                  {fit.length ? (
                    <ActionForm action={partnerSuggest.bind(null, r.id)} submit="ترشيح للعميل" pendingText="جارٍ الإرسال…" small className="grid gap-2">
                      <Select name="propertyId" required aria-label="العقار المرشح" empty="اختر عقاراً من عقاراتك" options={fit.map((p) => ({ value: p.id, label: `${p.code}، ${p.area}، ${money(p.price, p.currency)}` }))} />
                    </ActionForm>
                  ) : (
                    <p className="text-sm text-muted">لا عقار آخر لديك من هذا النوع والغرض.</p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
