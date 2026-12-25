import Image from "next/image";
import Link from "next/link";
import { Frame } from "@/components/motion";
import { PropertyCard } from "@/components/property-view";
import { publicListings } from "@/server/dto";
import { refs } from "@/server/refs";
import { getSetting } from "@/server/settings";
import { waLink } from "@/lib/format";

const STEPS = [
  ["ترسل مواصفاتك", "الغرض والمدينة والميزانية، وما هو إلزامي وما هو مفضّل. ثلاث خطوات قصيرة."],
  ["نتصل بك ونؤكد التفاصيل", "نراجع طلبك معك ونتفق على رسوم البحث قبل أن نبدأ."],
  ["نفرز ونرسل المطابق فقط", "نبحث في مخزوننا ولدى المكاتب الشريكة، وترى كل عرض مع نسبة مطابقته لطلبك."],
  ["تعاين وتقرر", "تطلب المعاينة من صفحة متابعة طلبك، ونرتب الموعد مع المالك أو المكتب."],
];

export default async function Home() {
  const [listings, { cities }, brand] = await Promise.all([publicListings(), refs(), getSetting("brand")]);
  const regions = [...new Set(cities.map((c) => c.region))];
  return (
    <>
      <section className="bg-warm">
        <div className="shell grid items-center gap-10 py-10 lg:grid-cols-[1.05fr_1fr] lg:py-16">
          <div>
            <h1 className="text-4xl leading-tight sm:text-5xl sm:leading-tight">قل لنا ماذا تريد، ونحن نبحث عنه</h1>
            <p className="mt-4 max-w-[52ch] text-lg">بدل أن تتصفح مئات الإعلانات، أرسل مواصفاتك وميزانيتك مرة واحدة. نفرز لك العقارات التي توافقها فعلاً، في أي مدينة ليبية.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/request" className="btn btn-primary">
                اطلب عقارك
              </Link>
              <Link href="/track" className="btn btn-ghost">
                متابعة طلبي
              </Link>
            </div>
          </div>
          <Frame className="mx-auto w-full max-w-lg text-olive">
            <Image src="/brand/hero.webp" alt="واجهة فيلا حديثة عند الغروب" width={780} height={705} priority unoptimized className="aspect-10/9 w-full rounded-lg object-cover" />
          </Frame>
        </div>
      </section>

      <section className="shell py-14">
        <h2 className="text-2xl sm:text-3xl">كيف يسير طلبك</h2>
        <ol className="mt-6 grid gap-x-10 sm:grid-cols-2">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="flex gap-4 border-t border-sand py-5">
              <span className="num text-3xl leading-none font-bold text-olive">{i + 1}</span>
              <div>
                <h3 className="text-lg">{t}</h3>
                <p className="text-muted">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-olive text-white">
        <div className="shell grid gap-8 py-14 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <h2 className="text-2xl sm:text-3xl">نبحث في كل ليبيا</h2>
            <p className="mt-3 max-w-[45ch]">اختر مدينتك وحيّك المفضّل، وأضف أحياء بديلة تقبلها.</p>
          </div>
          <dl className="grid">
            {regions.map((r) => {
              const own = cities.filter((c) => c.region === r);
              return (
                <div key={r} className="grid gap-1 border-t border-white/25 py-4 sm:grid-cols-[11rem_1fr]">
                  <dt className="font-bold">{r}</dt>
                  <dd>
                    {own.slice(0, 7).map((c) => c.name).join("، ")}
                    {own.length > 7 && "، وغيرها"}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </section>

      {listings.length > 0 && (
        <section className="shell py-14">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-2xl sm:text-3xl">معروض للعموم الآن</h2>
            <Link href="/listings" className="link">
              كل العقارات المعروضة
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {listings.slice(0, 3).map((p) => (
              <PropertyCard key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}

      <section className="shell grid gap-10 py-14 lg:grid-cols-2">
        <div>
          <h2 className="text-2xl">التكلفة واضحة من البداية</h2>
          <p className="mt-3 max-w-[60ch] text-muted">
            رسوم بحث رمزية نتفق عليها قبل البدء، وتُخصم من العمولة أو تُعاد إليك وفق الاتفاق. عمولة الوساطة بين <span className="num">1%</span> و<span className="num">3%</span>، وتُستحق عند إتمام الصفقة فقط.
          </p>
        </div>
        <div>
          <h2 className="text-2xl">لديك مكتب عقاري؟</h2>
          <p className="mt-3 max-w-[60ch] text-muted">ارفع عقاراتك دون أن تظهر للعموم، ونعرضها على العملاء المطابقين فقط. لا يرى أي مكتب عقارات غيره ولا بيانات المشترين.</p>
          {brand.whatsapp && (
            <a className="btn btn-ghost mt-4" target="_blank" rel="noreferrer" href={waLink(brand.whatsapp, "السلام عليكم، لدينا مكتب عقاري ونرغب في الانضمام إلى شركاء إيجاد.")}>
              انضم كمكتب شريك
            </a>
          )}
        </div>
      </section>
    </>
  );
}
