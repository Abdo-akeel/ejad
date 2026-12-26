"use server";
import { after } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp, login, logout, openClientSession, openTracking, rateLimit, requireRole } from "@/server/auth";
import { guard, str } from "@/server/action";
import { parse } from "@/server/properties";
import { createRequest, requestSchema } from "@/server/requests";
import { respond } from "@/server/dispatch";
import { db } from "@/server/db";
import { newEventId, sendCapi } from "@/server/meta";
import { sendTemplate, waReady } from "@/server/whatsapp";
import type { Result } from "@/lib/result";

async function browserCtx(path: string) {
  const [h, c] = [await headers(), await cookies()];
  return { ip: await clientIp(), userAgent: h.get("user-agent") ?? undefined, fbp: c.get("_fbp")?.value, fbc: c.get("_fbc")?.value, url: `${process.env.APP_URL ?? ""}${path}` };
}

export async function submitRequest(input: unknown) {
  return guard(async () => {
    await rateLimit(`request:${await clientIp()}`, 10, 60);
    const r = await createRequest(parse(requestSchema, input), "web");
    await openClientSession(r.id);
    const eventId = newEventId();
    const ctx = await browserCtx("/request");
    after(async () => {
      await sendCapi("Lead", eventId, { ...ctx, phone: r.phone, externalId: r.id });
      if (await waReady()) await sendTemplate("ejad_request_received", r.phone, [r.name, r.trackingCode, r.trackingToken], { requestId: r.id });
    });
    return { ok: true as const, trackingCode: r.trackingCode, link: `${process.env.APP_URL ?? ""}/t/${r.trackingToken}`, eventId };
  });
}

export async function track(fd: FormData): Promise<Result> {
  return guard(async () => {
    await openTracking(str(fd, "code"), str(fd, "last4"));
    redirect("/track");
  });
}

export async function respondToOffer(itemId: string, response: "interested" | "viewing_requested" | "rejected", reason?: string) {
  const s = await requireRole("client");
  return guard(async () => {
    if (!["interested", "viewing_requested", "rejected"].includes(response)) return { ok: false as const, error: "رد غير معروف." };
    const { viewingId } = await respond(s.requestId, String(itemId), response, reason && String(reason));
    let eventId: string | null = null;
    if (viewingId) {
      const id = (eventId = newEventId());
      const ctx = await browserCtx("/track");
      const r = await db.buyerRequest.findUniqueOrThrow({ where: { id: s.requestId }, select: { buyer: { select: { phone: true } } } });
      after(() => sendCapi("Schedule", id, { ...ctx, phone: r.buyer.phone, externalId: s.requestId }));
    }
    return { ok: true as const, eventId };
  });
}

export async function staffLogin(fd: FormData): Promise<Result> {
  return guard(async () => {
    const role = await login(str(fd, "email"), String(fd.get("password") ?? ""));
    redirect(role === "admin" ? "/admin" : "/partner");
  });
}
export async function staffLogout() {
  await logout("staff");
  redirect("/login");
}
export async function clientLogout() {
  await logout("client");
  redirect("/track");
}
