import type { Metadata } from "next";
import { StaffShell } from "@/components/shell";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "الإدارة", robots: { index: false } };
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await requireRole("admin");
  const [fresh, review, viewings, unread] = await Promise.all([
    db.buyerRequest.count({ where: { status: "new" } }),
    db.property.count({ where: { reviewedAt: null, status: "internal_matching" } }),
    db.viewing.count({ where: { status: "requested" } }),
    db.notification.count({ where: { readAt: null } }),
  ]);
  return (
    <StaffShell
      home="/admin"
      name={s.name}
      items={[
        { href: "/admin", label: "الرئيسية" },
        { href: "/admin/requests", label: "الطلبات", count: fresh },
        { href: "/admin/properties", label: "العقارات", count: review },
        { href: "/admin/viewings", label: "المعاينات", count: viewings },
        { href: "/admin/offices", label: "المكاتب" },
        { href: "/admin/finance", label: "المالية" },
        { href: "/admin/reports", label: "التقارير" },
        { href: "/admin/notifications", label: "الإشعارات", count: unread },
        { href: "/admin/integrations", label: "التكاملات" },
        { href: "/admin/settings", label: "الإعدادات" },
      ]}
    >
      {children}
    </StaffShell>
  );
}
