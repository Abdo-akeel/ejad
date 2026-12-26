import { addAreas, addCity, changePassword, saveCommission, saveContact, saveFeatures, saveNumbers, saveRate, toggleArea, toggleCity } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { Card, Field, Num, PageHead, Select } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { fmtDateTime } from "@/lib/format";
import { commissionText, options, RENT_MONTHS, RENT_PAYER } from "@/lib/labels";

const SLA = [
  ["firstContactHours", "أول اتصال (ساعات عمل)"],
  ["firstOfferHours", "أول عرض بعد بدء البحث (ساعات)"],
  ["followUpDays", "متابعة من لم يرد (أيام)"],
  ["confirmDays", "تأكيد توفر العقار (أيام)"],
  ["dayStart", "بداية الدوام (ساعة)"],
  ["dayEnd", "نهاية الدوام (ساعة)"],
] as const;
const WEIGHTS = [
  ["price", "وزن السعر"],
  ["area", "وزن الحي"],
  ["size", "وزن المساحة"],
  ["amenities", "وزن المرافق المفضّلة"],
  ["floor", "وزن الطابق"],
  ["budgetOver", "أقصى تجاوز للميزانية %"],
  ["sizeTolerance", "سماحية المساحة %"],
] as const;

const FEATURES = [
  ["partnerPortal", "بوابة المكاتب الذاتية", "دخول المكاتب لرفع عقاراتها بنفسها. حين تكون موقوفة لا يستطيع أي مكتب الدخول."],
  ["periodClosing", "إقفال الفترات المحاسبية", "يمنع القيود بتاريخ أقدم من آخر توزيع أرباح."],
  ["whatsappApi", "الإرسال الآلي عبر WhatsApp Cloud API", "حين يكون موقوفاً يبقى زر واتساب اليدوي، وكل رسالة تُسجل."],
  ["metaPixel", "Meta Pixel وCAPI", "تتبع زوار الموقع للإعلانات. استقبال عملاء Lead Ads لا يتأثر بهذا الخيار."],
] as const;

export default async function Settings() {
  await requireRole("admin");
  const [regions, currencies, rates, sla, matching, features, commission, finance, brand] = await Promise.all([
    db.region.findMany({ orderBy: { sort: "asc" }, include: { cities: { orderBy: { sort: "asc" }, include: { areas: { orderBy: { name: "asc" }, select: { id: true, name: true, active: true } } } } } }),
    db.currency.findMany({ orderBy: [{ isBase: "desc" }, { code: "desc" }] }),
    db.fxRate.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
    getSetting("sla"),
    getSetting("matching"),
    getSetting("features"),
    getSetting("commission"),
    getSetting("finance"),
    getSetting("brand"),
  ]);
  const inputs = (list: readonly (readonly [string, string])[], v: Record<string, unknown>) =>
    list.map(([k, l]) => (
      <Field key={k} label={l}>
        <input name={k} required inputMode="decimal" dir="ltr" defaultValue={String(v[k])} className="field text-end" />
      </Field>
    ));
  return (
    <>
      <PageHead title="الإعدادات" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="العمولة والاحتياطي">
          <ActionForm action={saveCommission} reset={false}>
            <div className="grid grid-cols-2 items-end gap-3">
              <Field label="عمولة البيع %">
                <input name="salePct" required inputMode="decimal" dir="ltr" defaultValue={commission.salePct} className="field text-end" />
              </Field>
              <Field label="عمولة الإيجار">
                <Select name="rentMonths" options={options(RENT_MONTHS)} defaultValue={commission.rentMonths} />
              </Field>
              <Field label="من يدفع عمولة الإيجار">
                <Select name="rentPayer" options={options(RENT_PAYER)} defaultValue={commission.rentPayer} />
              </Field>
              <Field label="احتياطي التشغيل والإعلانات %">
                <input name="reservePct" required inputMode="decimal" dir="ltr" defaultValue={finance.reservePct} className="field text-end" />
              </Field>
            </div>
          </ActionForm>
          <p className="mt-3 border-t border-sand pt-3 text-sm text-muted">
            يظهر للعميل: عمولة البيع {commissionText(commission).sale} عمولة الإيجار {commissionText(commission).rent}
          </p>
        </Card>
        <Card title={<span id="features">الميزات</span>}>
          <ActionForm action={saveFeatures} reset={false}>
            <ul className="grid gap-3">
              {FEATURES.map(([k, l, hint]) => (
                <li key={k}>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" name={k} defaultChecked={features[k]} className="mt-1 size-5 shrink-0 accent-olive" />
                    <span>
                      <b>{l}</b>
                      <span className="block text-sm text-muted">{hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </ActionForm>
        </Card>
        <Card title="رقم واتساب العام">
          <ActionForm action={saveContact} reset={false}>
            <Field label="الرقم الظاهر في الموقع">
              <input name="whatsapp" type="tel" required dir="ltr" defaultValue={brand.whatsapp && `+${brand.whatsapp}`} className="field text-end" />
            </Field>
          </ActionForm>
        </Card>
        <Card title="مناطق ليبيا ومدنها" className="lg:col-span-2">
          <p className="mb-3 text-sm text-muted">المدينة أو الحي الموقوف لا يظهر في النماذج الجديدة ولا للعموم، وتبقى سجلاته السابقة كما هي. الإطلاق الأول على طرابلس، وتُفعّل بقية المدن من هنا.</p>
          <div className="grid gap-2">
            {regions.map((r) => (
              <details key={r.id} className="rounded-lg border border-sand">
                <summary className="px-4 py-3 font-bold">
                  {r.name} <span className="font-normal text-muted">(<Num>{r.cities.length}</Num> مدينة)</span>
                </summary>
                <ul className="divide-y divide-sand border-t border-sand">
                  {r.cities.map((c) => (
                    <li key={c.id} className={c.active ? "" : "bg-warm"}>
                      <details>
                        <summary className="px-6 py-2.5">
                          {c.name} <span className="text-sm text-muted">{c.active ? <><Num>{c.areas.filter((a) => a.active).length}</Num> حي</> : "موقوفة"}</span>
                        </summary>
                        <div className="grid gap-4 px-6 pb-4">
                          <div className="flex flex-wrap gap-2">
                            {c.areas.map((a) => (
                              <ActionForm key={a.id} action={toggleArea.bind(null, a.id)} submit={a.active ? a.name : `${a.name} (موقوف)`} pendingText="…" tone={a.active ? "btn-ghost" : "btn-danger"} small className="" confirm={a.active ? `إيقاف ${a.name}؟` : undefined} />
                            ))}
                          </div>
                          <ActionForm action={addAreas.bind(null, c.id)} submit="إضافة الأحياء" tone="btn-ghost" small className="grid gap-2">
                            <Field label={`أحياء جديدة في ${c.name}`} hint="افصل بينها بفاصلة أو سطر جديد.">
                              <textarea name="names" rows={2} required className="field" />
                            </Field>
                          </ActionForm>
                          <ActionForm action={toggleCity.bind(null, c.id)} submit={c.active ? "إيقاف المدينة" : "تفعيل المدينة"} confirm={c.active ? "تأكيد الإيقاف" : undefined} tone="btn-ghost" small className="" />
                        </div>
                      </details>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
          <ActionForm action={addCity} submit="إضافة المدينة" tone="btn-ghost" className="mt-5 grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="مدينة جديدة">
                <input name="name" required className="field" />
              </Field>
              <Field label="المنطقة">
                <Select name="regionId" required empty="اختر المنطقة" options={regions.map((r) => ({ value: r.id, label: r.name }))} />
              </Field>
            </div>
          </ActionForm>
        </Card>

        <Card title="العملات">
          <ul className="mb-4 grid gap-1">
            {currencies.map((c) => (
              <li key={c.code} className="flex justify-between gap-3">
                <span>
                  {c.name} <Num>{c.code}</Num>
                </span>
                <span className="text-muted">{c.isBase ? "العملة الأساسية" : c.active ? <><Num>{String(c.rateToBase)}</Num> د.ل</> : "غير مفعّلة"}</span>
              </li>
            ))}
          </ul>
          <p className="mb-3 text-sm text-muted">النظام يعمل بالدينار الليبي. إدخال سعر صرف لعملة أخرى يفعّلها في النماذج.</p>
          <ActionForm action={saveRate} submit="حفظ السعر" tone="btn-ghost">
            <div className="grid grid-cols-2 gap-3">
              <Field label="رمز العملة">
                <input name="code" required maxLength={3} dir="ltr" placeholder="USD" className="field" />
              </Field>
              <Field label="السعر (د.ل)">
                <input name="rate" required inputMode="decimal" dir="ltr" className="field text-end" />
              </Field>
            </div>
            <Field label="الاسم" hint="للعملة الجديدة فقط.">
              <input name="name" className="field" />
            </Field>
          </ActionForm>
          {rates.length > 0 && (
            <ul className="mt-4 border-t border-sand pt-3 text-sm text-muted">
              {rates.map((r) => (
                <li key={r.id}>
                  <Num>{r.currency}</Num> <Num>{String(r.rate)}</Num>، {r.setBy}، {fmtDateTime(r.createdAt)}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="كلمة المرور">
          <ActionForm action={changePassword} submit="تغيير كلمة المرور">
            <Field label="الحالية">
              <input name="current" type="password" required autoComplete="current-password" dir="ltr" className="field" />
            </Field>
            <Field label="الجديدة" hint="10 خانات على الأقل.">
              <input name="next" type="password" required minLength={10} autoComplete="new-password" dir="ltr" className="field" />
            </Field>
          </ActionForm>
        </Card>
        <Card title="مهل المتابعة">
          <ActionForm action={saveNumbers.bind(null, "sla")} reset={false}>
            <div className="grid grid-cols-2 items-end gap-3">{inputs(SLA, sla)}</div>
          </ActionForm>
        </Card>
        <Card title="نسبة المطابقة">
          <ActionForm action={saveNumbers.bind(null, "matching")} reset={false}>
            <div className="grid grid-cols-2 items-end gap-3">{inputs(WEIGHTS, matching)}</div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
