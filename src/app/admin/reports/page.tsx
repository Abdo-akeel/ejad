import { Bars } from "@/components/charts";
import { one, type Query } from "@/components/pager";
import { Card, Empty, Field, Num, PageHead, Scroll } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { reports } from "@/server/reports";
import { currencyUnit, fmtDate, money, tripoliToday } from "@/lib/format";

const valid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export default async function Reports({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const q = await searchParams;
  const today = tripoliToday();
  const to = valid(one(q, "to")) ? one(q, "to") : today;
  const from = valid(one(q, "from")) ? one(q, "from") : tripoliToday(new Date(Date.parse(to) - 89 * 86400e3));
  // بداية اليوم ونهايته بتوقيت طرابلس
  const r = await reports(new Date(`${from}T00:00:00+02:00`), new Date(`${to}T23:59:59.999+02:00`));
  const first = r.funnel[0].value;
  return (
    <>
      <PageHead title="التقارير" sub={`من ${fmtDate(from)} إلى ${fmtDate(to)}`} />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <Field label="من">
          <input type="date" name="from" defaultValue={from} max={today} className="field" />
        </Field>
        <Field label="إلى">
          <input type="date" name="to" defaultValue={to} max={today} className="field" />
        </Field>
        <button className="btn btn-ghost">تحديث</button>
      </form>
      {!first && !r.months.length ? (
        <Empty title="لا بيانات في هذه الفترة">اختر فترة أوسع.</Empty>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <Card title="من الطلب إلى الصفقة">
            <Bars label="قمع التحويل" data={r.funnel} series={["value"]} names={{ value: "العدد" }} />
            <p className="mt-3 text-sm text-muted">
              <Num>{first ? Math.round((r.funnel[4].value / first) * 100) : 0}%</Num> من الطلبات انتهت بصفقة. ردود إيجابية على <Num>{r.responses.positive}</Num> من <Num>{r.responses.sent}</Num> عرض، ورفض <Num>{r.responses.rejected}</Num>. المعاينات: <Num>{r.viewings}</Num>.
            </p>
          </Card>
          {r.byRegion.length > 1 && (
            <Card title="الطلبات والعروض حسب مناطق ليبيا">
              <Bars label="الطلبات والعروض حسب المنطقة" data={r.byRegion} series={["طلبات", "عروض"]} />
            </Card>
          )}
          {r.byCity.length > 1 && (
            <Card title="أكثر المدن طلباً">
              <Bars label="الطلبات والعروض حسب المدينة" data={r.byCity} series={["طلبات", "عروض"]} />
            </Card>
          )}
          {r.gap.length > 0 && (
            <Card title="فجوة العرض والطلب">
              <p className="mb-2 text-sm text-muted">الطلبات المفتوحة في الفترة مقابل المتوفر الآن. ابدأ من الأعلى حين تبحث عن مخزون.</p>
              <Bars label="فجوة العرض والطلب" data={r.gap} series={["طلب", "متوفر"]} />
            </Card>
          )}
          {r.topAmenities.length > 0 && (
            <Card title="أكثر المرافق طلباً">
              <Bars label="المرافق المطلوبة" data={r.topAmenities} series={["إلزامي", "مفضّل"]} />
            </Card>
          )}
          {r.months.length > 0 && (
            <Card title="الإيرادات والمصروفات شهرياً (د.ل)">
              <Bars label="الإيرادات والمصروفات" data={r.months.map(({ name, إيرادات, مصروفات }) => ({ name, إيرادات, مصروفات }))} series={["إيرادات", "مصروفات"]} unit="د.ل" />
              <h3 className="mt-4 mb-2">الربحية حسب العملة</h3>
              <Scroll>
                <table className="table">
                  <thead>
                    <tr>
                      <th>العملة</th>
                      <th>إيرادات</th>
                      <th>مصروفات</th>
                      <th>الصافي (د.ل)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.currencies.map((c) => (
                      <tr key={c.currency}>
                        <td>
                          {currencyUnit(c.currency)}
                        </td>
                        <td>{money(c.revenue, c.currency)}</td>
                        <td>{money(c.expense, c.currency)}</td>
                        <td>{money(c.netBase)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Scroll>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
