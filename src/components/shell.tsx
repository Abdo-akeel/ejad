import Link from "next/link";
import type { ReactNode } from "react";
import { staffLogout } from "@/app/actions/public";
import { MenuDrawer } from "./motion";
import { Nav, type NavItem } from "./nav";
import { Mark } from "./ui";

/** إطار لوحتي الإدارة والمكتب: شريط جانبي على سطح المكتب، ولوح جانبي على الجوال */
export function StaffShell({ home, name, items, children }: { home: string; name: string; items: NavItem[]; children: ReactNode }) {
  const out = (cls: string) => (
    <form action={staffLogout} className="mt-4">
      <button className={`min-h-11 w-full rounded-lg px-3 text-start text-sm ${cls}`}>خروج ({name})</button>
    </form>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-olive p-4 text-white lg:flex">
        <Link href={home} className="mb-6 flex items-center gap-2.5 px-2">
          <Mark className="w-9" />
          <span className="text-xl font-bold">إيجاد</span>
        </Link>
        <Nav items={items} dark />
        <div className="mt-auto">{out("hover:bg-olive-deep")}</div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-sand bg-white px-4 py-2 lg:hidden">
          <Link href={home} className="flex items-center gap-2 text-olive">
            <Mark className="w-8" />
            <b className="text-ink">إيجاد</b>
          </Link>
          <MenuDrawer>
            <Nav items={items} />
            {out("border border-sand hover:bg-warm")}
          </MenuDrawer>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
