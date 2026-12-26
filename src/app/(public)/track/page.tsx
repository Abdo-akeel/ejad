import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { clientLogout, track } from "@/app/actions/public";
import { ActionForm } from "@/components/form";
import { OfferResponse } from "@/components/offer-response";
import { Gallery, Price, propertyTitle, PropertySpecs } from "@/components/property-view";
import { Badge, Card, Empty, Field, Num, PageHead } from "@/components/ui";
import { getRole } from "@/server/auth";
import { clientRequest } from "@/server/dto";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { budgetText, PURPOSE, RESPONSE, VIEWING, wantedLabel } from "@/lib/labels";

export const metadata: Metadata = { title: "متابعة طلبي", robots: { index: false } };

const STATE = {
  new: "وصلنا طلبك، وسنتصل بك لتأكيد التفاصيل.",
  searching: "نبحث الآن عن عقارات توافق طلبك.",
  offers_sent: "أرسلنا لك عروضاً. ردك عليها يوجّه بحثنا القادم.",
  viewing: "طلبك في مرحلة المعاينة.",
  negotiating: "طلبك في مرحلة التفاوض.",
  won: "تمت الصفقة. مبارك.",
  lost: "هذا الطلب مغلق. تواصل معنا إن أردت استئناف البحث.",
} as const;

export default async function Track({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const s = await getRole("client");
  if (!s)
    return (
      <div className="shell max-w-md! py-10">
        <PageHead title="متابعة طلبي" sub="أدخل الرمز الذي وصلك عند إرسال الطلب." />
        {(await searchParams).link && (
          <p role="alert" className="mb-4 rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">
            تعذر فتح الرابط. تأكد أنك نسخته كاملاً، أو أدخل رمزك هنا، أو حاول بعد ربع ساعة.
          </p>
        )}
        <ActionForm action={track} submit="فتح طلبي" pendingText="جارٍ التحقق…" className="card grid gap-4" reset={false}>
          <Field label="رمز المتابعة">
            <input name="code" required dir="ltr" autoCapitalize="characters" autoComplete="off" placeholder="EJ-XXXX-XXXX" className="field" />
          </Field>
          <Field label="آخر 4 أرقام من هاتفك">
            <input name="last4" required dir="ltr" inputMode="numeric" minLength={4} maxLength={4} autoComplete="off" className="field" />
          </Field>
        </ActionForm>
      </div>
    );

  const r = await clientRequest(s.requestId);
  const closed = r.status === "won" || r.status === "lost";
  return (
    <div className="shell max-w-3xl! py-8">
      <PageHead
        title={`أهلاً ${r.buyerName}`}
        sub={
          <>
            طلب {PURPOSE[r.purpose]} {wantedLabel(r)}
            {r.city && `، ${r.city}`}
            {r.area && `، ${r.area}`}
            {r.budgetMax && `. حتى ${budgetText(r)}`}
          </>
        }
      >
        <form action={clientLogout}>
          <button className="btn btn-ghost btn-sm">خروج</button>
        </form>
      </PageHead>

      <p className="rounded-(--radius-card) bg-olive px-5 py-4 text-white">
        <b className="block">{STATE[r.status]}</b>
        رمز المتابعة <Num>{r.trackingCode}</Num>
      </p>

      {(r.viewings.length > 0 || r.files.length > 0) && (
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {r.viewings.length > 0 && (
            <Card title="المعاينات">
              <ul className="grid gap-2">
                {r.viewings.map((v) => (
                  <li key={v.id}>
                    <Num>{v.code}</Num>: {v.status === "confirmed" && v.scheduledAt ? fmtDateTime(v.scheduledAt) : VIEWING[v.status]}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {r.files.length > 0 && (
            <Card title="ملفات العروض">
              <ul className="grid gap-2">
                {r.files.map((f) => (
                  <li key={f.id}>
                    <a className="link" href={`/api/batches/${f.id}/pdf`} target="_blank" rel="noreferrer">
                      <FileText size={16} className="me-1 inline" />
                      عروض {fmtDate(f.sentAt)}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      <h2 className="mt-8 mb-3 text-xl">العروض المرسلة لك</h2>
      {!r.offers.length ? (
        <Empty title="لا عروض بعد">تظهر هنا فور إرسالها.</Empty>
      ) : (
        <div className="grid gap-5">
          {r.offers.map((o) => (
            <article key={o.itemId} className="card grid gap-4">
              <Gallery ids={o.property.images} alt={propertyTitle(o.property)} />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-olive">
                    <Num>{o.property.code}</Num>
                  </p>
                  <h3 className="text-lg">{propertyTitle(o.property)}</h3>
                  <p className="text-muted">
                    {o.property.city}، {o.property.area}
                  </p>
                </div>
              </div>
              <p className="rounded-lg bg-olive-soft px-3 py-2 font-semibold text-olive-deep">{o.match}</p>
              <Price p={o.property} />
              <div>
                <PropertySpecs p={o.property} />
              </div>
              <div className="border-t border-sand pt-4">
                {o.response !== "pending" && (
                  <p className="mb-3">
                    ردك: <Badge tone={o.response === "rejected" ? "plain" : "olive"}>{RESPONSE[o.response]}</Badge> {o.rejectReason && <span className="text-sm text-muted">{o.rejectReason}</span>}
                  </p>
                )}
                {!o.available ? <p className="text-muted">هذا العقار لم يعد متاحاً.</p> : !closed && <OfferResponse itemId={o.itemId} response={o.response} />}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
