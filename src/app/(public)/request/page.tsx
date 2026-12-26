import type { Metadata } from "next";
import { RequestForm } from "@/components/request-form";
import { PageHead } from "@/components/ui";
import { refs } from "@/server/refs";
import { getSetting } from "@/server/settings";
import { commissionText } from "@/lib/labels";

export const metadata: Metadata = { title: "اطلب عقارك" };
export default async function RequestPage() {
  const [lists, commission] = await Promise.all([refs(), getSetting("commission")]);
  return (
    <div className="shell max-w-2xl! py-8">
      <PageHead title="اطلب عقارك" sub="ثلاث خطوات قصيرة، ثم نتصل بك لتأكيد التفاصيل." />
      <RequestForm refs={lists} mode="public" commission={commissionText(commission)} />
    </div>
  );
}
