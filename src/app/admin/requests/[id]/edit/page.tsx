import { notFound } from "next/navigation";
import { RequestForm } from "@/components/request-form";
import { Back, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { adminRequest } from "@/server/dto";
import { refs } from "@/server/refs";
import { furnishedKey, typeKeys } from "@/lib/labels";

const s = (v: unknown) => (v == null ? "" : String(v));
export default async function EditRequest({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin");
  const { id } = await params;
  const r = await adminRequest(id);
  if (!r) notFound();
  const lists = await refs(r.cityId);
  return (
    <div className="max-w-2xl">
      <Back href={`/admin/requests/${id}`}>الطلب</Back>
      <PageHead title={`تعديل طلب ${r.buyer.name}`} />
      <RequestForm
        refs={lists}
        mode="admin"
        id={id}
        initial={{
          purpose: r.purpose,
          category: r.category,
          type: s(r.type),
          altTypes: typeKeys(r.altTypes),
          cityId: s(r.cityId),
          areaId: s(r.areaId),
          altAreaIds: r.altAreas.map((a) => a.areaId),
          budgetMax: s(r.budgetMax),
          budgetPeriod: r.budgetPeriod ?? "monthly",
          currency: r.currency,
          sizeMin: s(r.sizeMin),
          sizeMax: s(r.sizeMax),
          floorMin: s(r.floorMin),
          floorMax: s(r.floorMax),
          furnished: furnishedKey(r.furnished),
          rentPayment: s(r.rentPayment),
          leaseMonths: s(r.leaseMonths),
          legalStatus: s(r.legalStatus),
          legalLevel: r.legalLevel ?? "preferred",
          amenities: Object.fromEntries(r.amenities.map((a) => [a.amenityKey, a.level])),
          notes: s(r.notes),
          name: r.buyer.name,
          phone: `+${r.buyer.phone}`,
        }}
      />
    </div>
  );
}
