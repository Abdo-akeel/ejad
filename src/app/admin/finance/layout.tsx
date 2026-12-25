import { FinanceTabs } from "@/components/finance-tabs";
import { requireRole } from "@/server/auth";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  await requireRole("admin");
  return (
    <>
      <FinanceTabs />
      {children}
    </>
  );
}
