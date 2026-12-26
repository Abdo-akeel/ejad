import type { PublicProperty } from "@/server/dto";
import type { ReactNode } from "react";
import { CATEGORY, LEGAL, PURPOSE_OFFER, rentRows, TYPE } from "@/lib/labels";
import { money, num } from "@/lib/format";
import { Mark, Num, Specs } from "./ui";

export const propertyTitle = (p: { type: keyof typeof TYPE; purpose: keyof typeof PURPOSE_OFFER }) => `${TYPE[p.type]} ${PURPOSE_OFFER[p.purpose]}`;

export function Photo({ id, alt, className = "" }: { id?: string; alt: string; className?: string }) {
  if (!id)
    return (
      <div className={`grid place-items-center bg-warm text-olive ${className}`}>
        <Mark className="w-14" />
      </div>
    );
  // الصورة محمية بجلسة المستخدم، فلا تمر عبر محسّن الصور الذي يطلبها بلا كوكيز
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/api/images/${id}`} alt={alt} loading="lazy" decoding="async" className={`object-cover ${className}`} />;
}

export function Gallery({ ids, alt }: { ids: string[]; alt: string }) {
  if (ids.length < 2) return <Photo id={ids[0]} alt={alt} className="aspect-4/3 w-full rounded-lg" />;
  return (
    <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto rounded-lg" tabIndex={0} role="group" aria-label={`صور ${alt}، مرّر أفقياً`}>
      {ids.map((id, i) => (
        <Photo key={id} id={id} alt={`${alt}، صورة ${i + 1} من ${ids.length}`} className="aspect-4/3 w-[88%] shrink-0 snap-start rounded-lg" />
      ))}
    </div>
  );
}
export const Price = ({ p }: { p: Pick<PublicProperty, "price" | "currency" | "purpose"> }) => (
  <p className="text-xl font-bold text-olive">
    {money(p.price, p.currency)}
    {p.purpose === "rent" && <small className="text-sm font-normal text-muted"> شهرياً</small>}
  </p>
);
export function PropertySpecs({ p }: { p: PublicProperty }) {
  const rows: [string, ReactNode][] = [["المساحة", <><Num>{num(p.size)}</Num> م²</>]];
  if (p.rooms != null) rows.push(["الغرف", <Num>{p.rooms}</Num>]);
  if (p.bathrooms != null) rows.push(["الحمامات", <Num>{p.bathrooms}</Num>]);
  if (p.floor != null) rows.push(["الطابق", p.floor === 0 ? "أرضي" : <Num>{p.floor}</Num>]);
  rows.push(...rentRows(p));
  rows.push(["التصنيف", CATEGORY[p.category]]);
  if (p.legalStatus) rows.push(["الوضع القانوني", LEGAL[p.legalStatus]]);
  return (
    <>
      <Specs rows={rows} />
      {p.amenities.length > 0 && <p className="mt-3 text-sm">{p.amenities.join("، ")}</p>}
      {p.highlights && <p className="mt-3 font-medium">{p.highlights}</p>}
      {p.description && <p className="mt-1 whitespace-pre-line text-muted">{p.description}</p>}
    </>
  );
}
export function PropertyCard({ p, children }: { p: PublicProperty; children?: ReactNode }) {
  return (
    <article className="overflow-hidden rounded-(--radius-card) border border-sand bg-white">
      <Photo id={p.images[0]} alt={propertyTitle(p)} className="aspect-4/3 w-full" />
      <div className="grid gap-1 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg">{propertyTitle(p)}</h3>
          <span className="text-sm font-semibold text-olive">
            <Num>{p.code}</Num>
          </span>
        </div>
        <p className="text-muted">
          {p.city}، {p.area}. <Num>{num(p.size)}</Num> م²
        </p>
        <Price p={p} />
        {children}
      </div>
    </article>
  );
}
