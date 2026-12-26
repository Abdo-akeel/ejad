import Link from "next/link";
import { one, PAGE, Pager, pageOf, type Query } from "@/components/pager";
import { Photo, propertyTitle } from "@/components/property-view";
import { Badge, Empty, Num, PageHead, Select } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db, searchText, type Prisma } from "@/server/db";
import { getSetting } from "@/server/settings";
import { isStale, staleWhere } from "@/server/sla";
import { ago, money, num } from "@/lib/format";
import { options, PROPERTY_STATUS, PURPOSE_OFFER, TYPE } from "@/lib/labels";
import type { PropertyStatus, PropertyType, Purpose } from "@/generated/prisma/enums";

export default async function Properties({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const q = await searchParams;
  const [status, purpose, type, region, text, page] = [one(q, "status"), one(q, "purpose"), one(q, "type"), one(q, "region"), searchText(one(q, "q")), pageOf(q)];
  const where: Prisma.PropertyWhereInput = {
    ...(status in PROPERTY_STATUS && { status: status as PropertyStatus }),
    ...(purpose in PURPOSE_OFFER && { purpose: purpose as Purpose }),
    ...(type in TYPE && { type: type as PropertyType }),
    ...(region && { city: { regionId: region } }),
    ...(one(q, "review") && { reviewedAt: null, status: "internal_matching" }),
    ...(one(q, "stale") && (await staleWhere())),
    ...(text && { OR: [{ code: { contains: text.toUpperCase() } }, { office: { name: { contains: text } } }, { area: { name: { contains: text } } }, { city: { name: { contains: text } } }] }),
  };
  const [rows, total, regions, staleCount, sla] = await Promise.all([
    db.property.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: { id: true, code: true, purpose: true, type: true, price: true, currency: true, size: true, status: true, reviewedAt: true, lastAvailabilityConfirmedAt: true, city: { select: { name: true } }, area: { select: { name: true } }, office: { select: { name: true } }, images: { select: { id: true }, take: 1, orderBy: { sort: "asc" } }, _count: { select: { items: true } } },
    }),
    db.property.count({ where }),
    db.region.findMany({ where: { cities: { some: { active: true } } }, orderBy: { sort: "asc" } }),
    staleWhere().then((where) => db.property.count({ where })),
    getSetting("sla"),
  ]);
  return (
    <>
      <PageHead title="العقارات" sub={<><Num>{total}</Num> عقار</>}>
        <Link href="/admin/properties/new" className="btn btn-primary">
          عقار جديد
        </Link>
      </PageHead>
      {staleCount > 0 && (
        <p className="mb-4 rounded-lg bg-alert-soft px-3 py-2 text-sm text-alert">
          <Num>{staleCount}</Num> عقار لم يُؤكد توفره منذ أكثر من <Num>{sla.confirmDays}</Num> يوماً.{" "}
          <Link href={one(q, "stale") ? "/admin/properties" : "/admin/properties?stale=1"} className="underline underline-offset-4">
            {one(q, "stale") ? "عرض كل العقارات" : "عرضها فقط"}
          </Link>
        </p>
      )}
      <form className="mb-5 flex flex-wrap gap-2">
        <input type="search" name="q" defaultValue={text} placeholder="كود أو مكتب أو حي" aria-label="بحث" className="field w-full! sm:w-52!" />
        <Select name="purpose" aria-label="الغرض" defaultValue={purpose} empty="بيع وإيجار" options={options(PURPOSE_OFFER)} className="w-auto!" />
        <Select name="type" aria-label="النوع" defaultValue={type} empty="كل الأنواع" options={options(TYPE)} className="w-auto!" />
        {regions.length > 1 && <Select name="region" aria-label="المنطقة" defaultValue={region} empty="كل ليبيا" options={regions.map((r) => ({ value: r.id, label: r.name }))} className="w-auto!" />}
        <Select name="status" aria-label="الحالة" defaultValue={status} empty="كل الحالات" options={options(PROPERTY_STATUS)} className="w-auto!" />
        <button className="btn btn-ghost">بحث</button>
      </form>
      {!rows.length ? (
        <Empty title="لا عقارات بهذا البحث" />
      ) : (
        <ul className="divide-y divide-sand rounded-(--radius-card) border border-sand">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/properties/${p.id}`} className="flex gap-3 px-3 py-3 hover:bg-warm sm:px-4">
                <Photo id={p.images[0]?.id} alt="" className="size-20 shrink-0 rounded-lg" />
                <span className="grid min-w-0 flex-1 gap-x-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center">
                  <span>
                    <b>
                      <Num>{p.code}</Num> {propertyTitle(p)}
                    </b>
                    <span className="block text-sm text-muted">
                      {p.city.name}، {p.area.name}، <Num>{num(p.size)}</Num> م²
                    </span>
                  </span>
                  <span>
                    <b className="text-olive">{money(String(p.price), p.currency)}</b>
                    <span className="block text-sm text-muted">{p.office?.name ?? "مخزون إيجاد"}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 sm:justify-end">
                    {!p.reviewedAt && <Badge tone="alert">يحتاج مراجعة</Badge>}
                    <Badge tone={p.status === "public" ? "olive" : p.status === "internal_matching" ? "sand" : "plain"}>{PROPERTY_STATUS[p.status]}</Badge>
                    <span className="text-sm text-muted">
                      أُرسل <Num>{p._count.items}</Num>
                    </span>
                    {isStale(p, sla.confirmDays) ? <Badge tone="alert">أكّد التوفر: آخر تأكيد {ago(p.lastAvailabilityConfirmedAt)}</Badge> : <span className="text-sm text-muted">أُكّد {ago(p.lastAvailabilityConfirmedAt)}</span>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager q={q} page={page} total={total} />
    </>
  );
}
