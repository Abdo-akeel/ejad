import { adminAddProperty, adminUploadPhoto } from "@/app/actions/admin";
import { PropertyForm } from "@/components/property-form";
import { Back, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { refs } from "@/server/refs";

export default async function NewProperty() {
  await requireRole("admin");
  const [lists, offices] = await Promise.all([refs(), db.office.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  return (
    <div className="max-w-2xl">
      <Back href="/admin/properties">العقارات</Back>
      <PageHead title="عقار جديد" />
      <PropertyForm refs={lists} action={adminAddProperty} upload={adminUploadPhoto} offices={offices.map((o) => ({ value: o.id, label: o.name }))} />
    </div>
  );
}
