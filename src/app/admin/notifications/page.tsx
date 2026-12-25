import { readAll, readNotification } from "@/app/actions/admin";
import { ActionForm } from "@/components/form";
import { Badge, Empty, PageHead } from "@/components/ui";
import { requireRole } from "@/server/auth";
import { db } from "@/server/db";
import { ago } from "@/lib/format";

export default async function Notifications() {
  await requireRole("admin");
  const rows = await db.notification.findMany({ orderBy: [{ readAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }], take: 100 });
  return (
    <>
      <PageHead title="الإشعارات">{rows.some((n) => !n.readAt) && <ActionForm action={readAll} submit="تعليم الكل كمقروء" pendingText="…" tone="btn-ghost" className="" />}</PageHead>
      {!rows.length ? (
        <Empty title="لا إشعارات" />
      ) : (
        <ul className="divide-y divide-sand rounded-(--radius-card) border border-sand">
          {rows.map((n) => (
            <li key={n.id}>
              <form action={readNotification}>
                <input type="hidden" name="id" value={n.id} />
                <button className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-start hover:bg-warm ${n.readAt ? "text-muted" : ""}`}>
                  <span>
                    <span className={n.readAt ? "" : "font-bold"}>{n.title}</span> {n.urgent && !n.readAt && <Badge tone="alert">عاجل</Badge>}
                    <span className="block text-sm">{n.body}</span>
                  </span>
                  <span className="text-sm text-muted">{ago(n.createdAt)}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
