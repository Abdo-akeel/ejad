import Link from "next/link";
import { one, PAGE, Pager, pageOf, type Query } from "@/components/pager";
import { Badge, Empty, Num, PageHead, Select } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db, searchText, type Prisma } from "@/server/db";
import { ago, toLatinDigits } from "@/lib/format";
import { budgetText, options, PURPOSE, REQUEST_STATUS, SERIOUSNESS, SERIOUSNESS_HINT, SOURCE, wantedLabel } from "@/lib/labels";
import type { RequestSeriousness, RequestStatus } from "@/generated/prisma/enums";

export default async function Requests({ searchParams }: { searchParams: Promise<Query> }) {
  await requireRole("admin");
  const q = await searchParams;
  const [status, region, serious, text, page] = [one(q, "status"), one(q, "region"), one(q, "seriousness"), searchText(toLatinDigits(one(q, "q"))), pageOf(q)];
  // الهاتف محفوظ بالصيغة الدولية، فيُبحث عنه بلا الصفر الأول
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  const where: Prisma.BuyerRequestWhereInput = {
    ...(status === "open" ? { status: { notIn: ["won", "lost"] } } : status in REQUEST_STATUS ? { status: status as RequestStatus } : {}),
    ...(serious === "none" ? { seriousness: null } : serious in SERIOUSNESS ? { seriousness: serious as RequestSeriousness } : {}),
    ...(region && { city: { regionId: region } }),
    ...(text && { OR: [{ trackingCode: { contains: text.toUpperCase() } }, { buyer: { name: { contains: text } } }, ...(digits.length > 2 ? [{ buyer: { phone: { contains: digits } } }] : [])] }),
  };
  const [rows, total, regions] = await Promise.all([
    db.buyerRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: { id: true, trackingCode: true, purpose: true, type: true, altTypes: true, category: true, budgetMax: true, budgetPeriod: true, seriousness: true, currency: true, status: true, source: true, createdAt: true, buyer: { select: { name: true } }, city: { select: { name: true } }, area: { select: { name: true } }, _count: { select: { items: true } } },
    }),
    db.buyerRequest.count({ where }),
    db.region.findMany({ where: { cities: { some: { active: true } } }, orderBy: { sort: "asc" } }),
  ]);
  const quick = (v: string) => `?${new URLSearchParams([...Object.entries(q).flatMap(([k, x]) => (typeof x === "string" && x && !["page", "seriousness"].includes(k) ? [[k, x]] : [])), ...(v ? [["seriousness", v]] : [])])}`;
  return (
    <>
      <PageHead title="الطلبات" sub={<><Num>{total}</Num> طلب</>}>
        <Link href="/admin/requests/new" className="btn btn-primary">
          طلب جديد
        </Link>
      </PageHead>
      <nav aria-label="جدية الطلب" className="mb-3 flex flex-wrap gap-2">
        {[["", "الكل"], ...Object.entries(SERIOUSNESS_HINT), ["none", "بلا تصنيف"]].map(([v, l]) => (
          <Link key={v} href={quick(v)} aria-current={serious === v ? "true" : undefined} className={`btn btn-sm ${serious === v ? "btn-primary" : "btn-ghost"}`}>
            {l}
          </Link>
        ))}
      </nav>
      <form className="mb-5 flex flex-wrap gap-2">
        <input type="search" name="q" defaultValue={one(q, "q")} placeholder="اسم أو هاتف أو رمز" aria-label="بحث" className="field w-full! sm:w-60!" />
        <Select name="status" aria-label="الحالة" defaultValue={status} empty="كل الحالات" options={[{ value: "open", label: "المفتوحة" }, ...options(REQUEST_STATUS)]} className="w-auto!" />
        {serious && <input type="hidden" name="seriousness" value={serious} />}
        {regions.length > 1 && <Select name="region" aria-label="المنطقة" defaultValue={region} empty="كل ليبيا" options={regions.map((r) => ({ value: r.id, label: r.name }))} className="w-auto!" />}
        <button className="btn btn-ghost">بحث</button>
      </form>
      {!rows.length ? (
        <Empty title="لا طلبات بهذا البحث" />
      ) : (
        <ul className="divide-y divide-sand rounded-(--radius-card) border border-sand">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/requests/${r.id}`} className="grid gap-x-4 gap-y-1 px-4 py-3 hover:bg-warm sm:grid-cols-[1.2fr_1.6fr_auto] sm:items-center">
                <span>
                  <b>{r.buyer.name}</b>
                  <span className="block text-sm text-muted">
                    <Num>{r.trackingCode}</Num>، {SOURCE[r.source]}
                  </span>
                </span>
                <span>
                  {PURPOSE[r.purpose]} {r.type ? wantedLabel(r) : "(النوع ناقص)"}، {[r.city?.name, r.area?.name].filter(Boolean).join("، ") || "المدينة ناقصة"}
                  <span className="block text-sm text-muted">{r.budgetMax ? `حتى ${budgetText(r)}` : "الميزانية ناقصة"}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {r.seriousness && <Badge tone={r.seriousness === "a" ? "olive" : r.seriousness === "b" ? "sand" : "plain"}>جدية {SERIOUSNESS[r.seriousness]}</Badge>}
                  <Badge tone={r.status === "new" ? "alert" : r.status === "won" ? "olive" : r.status === "lost" ? "plain" : "sand"}>{REQUEST_STATUS[r.status]}</Badge>
                  <span className="text-sm text-muted">{ago(r.createdAt)}</span>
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
