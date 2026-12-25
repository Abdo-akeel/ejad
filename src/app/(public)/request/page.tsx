import type { Metadata } from "next";
import { RequestForm } from "@/components/request-form";
import { PageHead } from "@/components/ui";
import { refs } from "@/server/refs";

export const metadata: Metadata = { title: "اطلب عقارك" };
export default async function RequestPage() {
  return (
    <div className="shell max-w-2xl! py-8">
      <PageHead title="اطلب عقارك" sub="ثلاث خطوات قصيرة، ثم نتصل بك لتأكيد التفاصيل." />
      <RequestForm refs={await refs()} mode="public" />
    </div>
  );
}
