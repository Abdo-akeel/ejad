import type { Metadata } from "next";
import { StaffShell } from "@/components/shell";
import { requireRole } from "@/server/auth";

export const metadata: Metadata = { title: "بوابة المكاتب", robots: { index: false } };
export default async function PartnerLayout({ children }: { children: React.ReactNode }) {
  const s = await requireRole("partner");
  return (
    <StaffShell
      home="/partner"
      name={s.name}
      items={[
        { href: "/partner", label: "عقاراتي" },
        { href: "/partner/properties/new", label: "إضافة عقار" },
        { href: "/partner/requests", label: "طلبات في أحيائك" },
        { href: "/partner/viewings", label: "المعاينات" },
      ]}
    >
      {children}
    </StaffShell>
  );
}
