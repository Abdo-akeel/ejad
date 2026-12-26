import type { Metadata } from "next";
import Link from "next/link";
import { CityOptions } from "@/components/fields";
import { Gallery, Price, propertyTitle, PropertySpecs } from "@/components/property-view";
import { Empty, Num, PageHead } from "@/components/ui";
import { publicListings } from "@/server/dto";
import { refs } from "@/server/refs";

export const metadata: Metadata = { title: "العقارات المعروضة" };
export default async function Listings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const purpose = q.purpose === "sale" || q.purpose === "rent" ? q.purpose : undefined;
  const cityId = typeof q.city === "string" && q.city ? q.city : undefined;
  const [rows, { cities }] = await Promise.all([publicListings({ ...(purpose && { purpose }), ...(cityId && { cityId }) }), refs()]);
  return (
    <div className="shell py-8">
      <PageHead title="العقارات المعروضة" sub="هذه عقارات وافق أصحابها على عرضها للعموم. أغلب ما لدينا لا يُعرض هنا ونرسله لمن يطابق طلبه." />
      <form className="mb-6 flex flex-wrap gap-2">
        <select name="purpose" defaultValue={purpose ?? ""} aria-label="الغرض" className="field w-auto!">
          <option value="">بيع وإيجار</option>
          <option value="sale">للبيع</option>
          <option value="rent">للإيجار</option>
        </select>
        {cities.length > 1 && (
          <select name="city" defaultValue={cityId ?? ""} aria-label="المدينة" className="field w-auto!">
            <option value="">كل المدن</option>
            <CityOptions cities={cities} />
          </select>
        )}
        <button className="btn btn-ghost">عرض</button>
      </form>
      {!rows.length ? (
        <Empty title="لا عقارات معروضة بهذا الاختيار">
          <p className="mb-4">أرسل مواصفاتك ونبحث لك في المخزون غير المعروض.</p>
          <Link href="/request" className="btn btn-primary">
            اطلب عقارك
          </Link>
        </Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {rows.map((p) => (
            <article key={p.id} className="card grid content-start gap-3">
              <Gallery ids={p.images} alt={propertyTitle(p)} />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg">{propertyTitle(p)}</h2>
                  <p className="text-muted">
                    {p.city}، {p.area}
                  </p>
                </div>
                <b className="text-olive">
                  <Num>{p.code}</Num>
                </b>
              </div>
              <Price p={p} />
              <div>
                <PropertySpecs p={p} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
