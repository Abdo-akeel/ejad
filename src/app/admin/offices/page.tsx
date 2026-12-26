import { createOffice, createOfficeLogin, resetOfficePassword, toggleOffice } from "@/app/actions/admin";
import { OfficeAreas } from "@/components/fields";
import { ActionForm } from "@/components/form";
import { Drawer } from "@/components/motion";
import { Badge, Card, Empty, Field, Num, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { refs } from "@/server/refs";
import { feature } from "@/server/settings";

export default async function Offices() {
  await requireRole("admin");
  const [rows, { cities }, portal] = await Promise.all([
    db.office.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true, contactName: true, phone: true, active: true, city: { select: { name: true } }, areas: { select: { area: { select: { name: true } } } }, users: { select: { email: true } }, _count: { select: { properties: true, suggestions: true } } } }),
    refs(),
    feature("partnerPortal"),
  ]);
  return (
    <>
      <PageHead title="المكاتب الشريكة" sub={portal ? "كل مكتب يرى عقاراته فقط، وطلبات مجهّلة في أحياء عمله." : "بوابة المكاتب موقوفة حالياً. أضف عقارات المكتب باسمه من صفحة العقارات."}>
        <Drawer trigger="مكتب جديد" title="مكتب جديد" className="btn btn-primary">
          <ActionForm action={createOffice} submit={portal ? "إنشاء الحساب" : "إضافة المكتب"} reset={false}>
            <Field label="اسم المكتب">
              <input name="name" required className="field" />
            </Field>
            <Field label="المسؤول">
              <input name="contactName" required className="field" />
            </Field>
            <Field label="الهاتف (واتساب)">
              <input name="phone" type="tel" required dir="ltr" className="field text-end" />
            </Field>
            {portal && (
              <Field label="بريد الدخول">
                <input name="email" type="email" required dir="ltr" autoComplete="off" className="field" />
              </Field>
            )}
            <OfficeAreas cities={cities} />
          </ActionForm>
        </Drawer>
      </PageHead>
      {!rows.length && <Empty title="لا مكاتب بعد">{portal ? "أضف أول مكتب شريك، ثم أرسل له البريد وكلمة المرور التي تظهر مرة واحدة." : "أضف أول مكتب شريك، ثم أدخل عقاراته باسمه."}</Empty>}
      <div className="grid gap-5 lg:grid-cols-2">
        {rows.map((o) => (
          <Card key={o.id} title={o.name} action={<Badge tone={o.active ? "olive" : "plain"}>{o.active ? "نشط" : "موقوف"}</Badge>}>
            <p>
              {o.contactName}،{" "}
              <a href={`tel:+${o.phone}`} className="link">
                <Num>+{o.phone}</Num>
              </a>
            </p>
            {portal && o.users[0] && (
              <p className="text-sm text-muted">
                <Num>{o.users[0].email}</Num>
              </p>
            )}
            <p>
              {o.city.name}: {o.areas.map((a) => a.area.name).join("، ")}
            </p>
            <p className="text-sm text-muted">
              <Num>{o._count.properties}</Num> عقار، <Num>{o._count.suggestions}</Num> ترشيح
            </p>
            <div className="mt-3 flex flex-wrap items-start gap-2">
              {portal && o.users[0] && <ActionForm action={resetOfficePassword.bind(null, o.id)} submit="كلمة مرور جديدة" confirm="تأكيد: يخرج المكتب من كل أجهزته" pendingText="…" tone="btn-ghost" small className="grid gap-2" />}
              {portal && !o.users[0] && (
                <Drawer trigger="إنشاء حساب دخول" title={`حساب دخول ${o.name}`}>
                  <ActionForm action={createOfficeLogin.bind(null, o.id)} submit="إنشاء الحساب">
                    <Field label="بريد الدخول">
                      <input name="email" type="email" required dir="ltr" autoComplete="off" className="field" />
                    </Field>
                  </ActionForm>
                </Drawer>
              )}
              <ActionForm action={toggleOffice.bind(null, o.id)} submit={o.active ? "إيقاف" : "تفعيل"} confirm={o.active ? "تأكيد الإيقاف" : undefined} pendingText="…" tone="btn-ghost" small className="grid gap-2" />
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
