import "server-only";
import { db } from "./db";
import { TYPE } from "@/lib/labels";

/** أرقام التقارير لفترة محددة. المالية تستثني قيود توزيع الأرباح */
export async function reports(from: Date, to: Date) {
  const range = { gte: from, lte: to };
  const [requests, properties, items, viewings, amenities, needs, lines, cities] = await Promise.all([
    db.buyerRequest.findMany({ where: { createdAt: range }, select: { id: true, status: true, cityId: true, areaId: true, type: true, purpose: true, firstOfferAt: true, firstContactAt: true, viewings: { select: { id: true }, take: 1 } } }),
    db.property.findMany({ where: { status: { in: ["internal_matching", "public"] } }, select: { cityId: true, type: true, purpose: true } }),
    db.dispatchItem.findMany({ where: { sentAt: range }, select: { response: true, request: { select: { cityId: true } } } }),
    db.viewing.count({ where: { createdAt: range } }),
    db.amenity.findMany({ orderBy: { sort: "asc" } }),
    db.requestAmenity.findMany({ where: { request: { createdAt: range } }, select: { amenityKey: true, level: true } }),
    db.journalLine.findMany({
      where: { account: { type: { in: ["revenue", "expense"] } }, entry: { date: range, source: { not: "settlement" } } },
      select: { currency: true, debit: true, credit: true, debitBase: true, creditBase: true, account: { select: { type: true } }, entry: { select: { date: true } } },
    }),
    db.city.findMany({ orderBy: [{ region: { sort: "asc" } }, { sort: "asc" }], include: { region: { select: { name: true } } } }),
  ]);

  const funnel = [
    { name: "طلبات", value: requests.length },
    { name: "تم الاتصال", value: requests.filter((r) => r.firstContactAt).length },
    { name: "أُرسل عرض", value: requests.filter((r) => r.firstOfferAt).length },
    { name: "معاينة", value: requests.filter((r) => r.viewings.length).length },
    { name: "صفقة", value: requests.filter((r) => r.status === "won").length },
  ];
  const cityRows = cities.map((c) => ({ name: c.name, region: c.region.name, طلبات: requests.filter((r) => r.cityId === c.id).length, عروض: items.filter((i) => i.request.cityId === c.id).length }));
  const byRegion = [...new Set(cityRows.map((c) => c.region))].map((name) => {
    const own = cityRows.filter((c) => c.region === name);
    return { name, طلبات: own.reduce((n, c) => n + c.طلبات, 0), عروض: own.reduce((n, c) => n + c.عروض, 0) };
  }).filter((r) => r.طلبات || r.عروض);
  const byCity = cityRows
    .filter((c) => c.طلبات || c.عروض)
    .sort((a, b) => b.طلبات - a.طلبات || b.عروض - a.عروض)
    .slice(0, 10)
    .map(({ region: _r, ...c }) => c);
  const topAmenities = amenities
    .map((a) => ({ name: a.name, إلزامي: needs.filter((n) => n.amenityKey === a.key && n.level === "mandatory").length, مفضّل: needs.filter((n) => n.amenityKey === a.key && n.level === "preferred").length }))
    .filter((a) => a.إلزامي + a.مفضّل)
    .sort((a, b) => b.إلزامي + b.مفضّل - a.إلزامي - a.مفضّل);

  const open = requests.filter((r) => !["won", "lost"].includes(r.status) && r.type);
  const gapKeys = [...new Set([...open.map((r) => `${r.purpose}|${r.cityId}|${r.type}`)])];
  const gap = gapKeys
    .map((k) => {
      const [purpose, cityId, type] = k.split("|");
      const same = (x: { purpose: string; cityId: string | null; type: string | null }) => x.purpose === purpose && x.cityId === cityId && x.type === type;
      return { name: `${TYPE[type as keyof typeof TYPE]} ${purpose === "sale" ? "شراء" : "إيجار"}، ${cities.find((c) => c.id === cityId)?.name ?? "بلا مدينة"}`, طلب: open.filter(same).length, متوفر: properties.filter(same).length };
    })
    .sort((a, b) => b.طلب - b.متوفر - (a.طلب - a.متوفر))
    .slice(0, 8);

  const curr = new Map<string, { currency: string; revenue: number; expense: number; netBase: number }>();
  const months = new Map<string, { name: string; إيرادات: number; مصروفات: number; الصافي: number }>();
  for (const l of lines) {
    const c = curr.get(l.currency) ?? { currency: l.currency, revenue: 0, expense: 0, netBase: 0 };
    const m = l.entry.date.toISOString().slice(0, 7);
    const mm = months.get(m) ?? { name: m, إيرادات: 0, مصروفات: 0, الصافي: 0 };
    const base = Number(l.creditBase) - Number(l.debitBase);
    if (l.account.type === "revenue") {
      c.revenue += Number(l.credit) - Number(l.debit);
      mm.إيرادات += base;
    } else {
      c.expense += Number(l.debit) - Number(l.credit);
      mm.مصروفات -= base;
    }
    c.netBase += base;
    mm.الصافي += base;
    curr.set(l.currency, c);
    months.set(m, mm);
  }
  const responses = { sent: items.length, positive: items.filter((i) => i.response === "interested" || i.response === "viewing_requested").length, rejected: items.filter((i) => i.response === "rejected").length };
  return { funnel, byRegion, byCity, topAmenities, gap, currencies: [...curr.values()], months: [...months.values()].sort((a, b) => a.name.localeCompare(b.name)), responses, viewings };
}
