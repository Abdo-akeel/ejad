import "server-only";
import { db } from "./db";

/** قوائم الاختيار للنماذج: مدن مرتبة حسب مناطق ليبيا، وأحياؤها، وعملات ومرافق فعّالة.
 *  keepCityId: مدينة موقوفة يحملها سجل قديم، فتبقى في نموذج تعديله */
export async function refs(keepCityId?: string | null) {
  const [cities, currencies, amenities] = await Promise.all([
    db.city.findMany({ where: keepCityId ? { OR: [{ active: true }, { id: keepCityId }] } : { active: true }, orderBy: [{ region: { sort: "asc" } }, { sort: "asc" }], select: { id: true, name: true, region: { select: { name: true } }, areas: { where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } } }),
    db.currency.findMany({ where: { active: true }, orderBy: [{ isBase: "desc" }, { code: "desc" }], select: { code: true, name: true } }),
    db.amenity.findMany({ orderBy: { sort: "asc" }, select: { key: true, name: true } }),
  ]);
  return { cities: cities.map((c) => ({ ...c, region: c.region.name })), currencies, amenities };
}
export type Refs = Awaited<ReturnType<typeof refs>>;
