import { RequestForm } from "@/components/request-form";
import { Back, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { refs } from "@/server/refs";

export default async function NewRequest() {
  await requireRole("admin");
  return (
    <div className="max-w-2xl">
      <Back href="/admin/requests">الطلبات</Back>
      <PageHead title="طلب جديد" sub="لعميل اتصل هاتفياً أو عبر واتساب." />
      <RequestForm refs={await refs()} mode="admin" />
    </div>
  );
}
