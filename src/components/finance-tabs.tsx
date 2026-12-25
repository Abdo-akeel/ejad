"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  ["/admin/finance", "شجرة الحسابات"],
  ["/admin/finance/journal", "القيود"],
  ["/admin/finance/invoices", "الفواتير"],
  ["/admin/finance/vouchers", "إيصالات القبض والصرف"],
  ["/admin/finance/settlement", "توزيع الأرباح"],
] as const;
export function FinanceTabs() {
  const path = usePathname();
  return (
    <nav aria-label="أقسام المالية" className="mb-6 flex gap-1 overflow-x-auto border-b border-sand">
      {TABS.map(([h, l]) => (
        <Link key={h} href={h} aria-current={path === h ? "page" : undefined} className={`-mb-px border-b-3 px-3 py-2 whitespace-nowrap ${path === h ? "border-olive font-semibold text-olive" : "border-transparent hover:border-sand"}`}>
          {l}
        </Link>
      ))}
    </nav>
  );
}
