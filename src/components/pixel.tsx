"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

type Fbq = ((...a: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[]; push: unknown; loaded: boolean; version: string; disablePushState: boolean };
type W = Window & { fbq?: Fbq; _fbq?: Fbq };

/** نواة Meta Pixel القياسية: طابور يستقبل الأحداث إلى أن يُحمَّل السكربت */
function ensure(id: string) {
  const w = window as W;
  if (w.fbq) return w.fbq;
  const f = ((...a: unknown[]) => (f.callMethod ? f.callMethod(...a) : f.queue.push(a))) as Fbq;
  Object.assign(f, { push: f, loaded: true, version: "2.0", queue: [], disablePushState: true });
  w.fbq = w._fbq = f;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.append(s);
  f("init", id);
  return f;
}
/** الحدث نفسه أرسله الخادم بالمعرّف نفسه، فتحسبه Meta مرة واحدة */
export const track = (name: "Lead" | "Schedule", eventID: string) => (window as W).fbq?.("track", name, {}, { eventID });

export function Pixel({ id }: { id: string }) {
  const path = usePathname();
  useEffect(() => {
    // randomUUID غير متاح خارج https
    const eventId = crypto.randomUUID?.();
    if (!eventId) return;
    ensure(id)("track", "PageView", {}, { eventID: eventId });
    fetch("/api/meta/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "PageView", eventId, path }), keepalive: true }).catch(() => {});
  }, [id, path]);
  return null;
}
