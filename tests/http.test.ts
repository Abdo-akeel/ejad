import { type ChildProcess, spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, globSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, test } from "vitest";
import sharp from "sharp";
import { db } from "@/server/db";
import { sha256 } from "@/server/crypto";
import { setSetting } from "@/server/settings";
import { dispatch } from "@/server/dispatch";
import { processImage } from "@/server/storage";
import { addProperty, addRequest, reset, SECRET_ADDRESS, SECRET_OWNER, world } from "./fixtures";

const PORT = 3999;
const base = `http://localhost:${PORT}`;
const CRON = "cron-test";
let server: ChildProcess;
const cookie: Record<string, string> = { anon: "" };
const ids: Record<string, string> = {};
const get = (path: string, who = "anon", init: RequestInit = {}) => fetch(base + path, { redirect: "manual", ...init, headers: { cookie: cookie[who], ...init.headers } });

beforeAll(async () => {
  if (!existsSync(".next/BUILD_ID")) throw new Error("شغّل npm run build أولاً");
  await reset();
  await setSetting("features", { partnerPortal: true, periodClosing: true, whatsappApi: true, metaPixel: true });
  const w = await world();
  const session = async (name: string, jar: string, data: { role: "admin" | "partner" | "client"; userId?: string; requestId?: string }) => {
    await db.session.create({ data: { ...data, tokenHash: sha256(name), expiresAt: new Date(Date.now() + 1e6) } });
    cookie[name] = `${jar}=${name}`;
  };
  const img = await processImage(await sharp({ create: { width: 400, height: 300, channels: 3, background: "#888" } }).png().toBuffer());
  const withImage = async (office: { id: string; userId: string }) => {
    const p = await addProperty(w, office.id, office.userId);
    const i = await db.propertyImage.create({ data: { propertyId: p.id, ...img } });
    await db.property.update({ where: { id: p.id }, data: { reviewedAt: new Date() } });
    return [p.id, i.id];
  };
  [ids.sentProp, ids.sentImg] = await withImage(w.o1);
  [ids.otherProp, ids.otherImg] = await withImage(w.o2);
  [ids.publicProp, ids.publicImg] = await withImage(w.o2);
  await db.property.update({ where: { id: ids.publicProp }, data: { status: "public" } });
  const [r1, r2] = [await addRequest(w), await addRequest(w, { phone: "0925550009", name: "زبون آخر" })];
  ids.req = r1.id;
  ids.token = r1.trackingToken;
  const d = await dispatch(w.admin.id, { requestId: r1.id, propertyIds: [ids.sentProp] });
  if (!d.ok || !d.pdf) throw new Error("لم يُولّد PDF، اضبط CHROME_PATH");
  ids.batch = d.batchId;
  await session("admin", "ejad_session", { role: "admin", userId: w.admin.id });
  await session("office1", "ejad_session", { role: "partner", userId: w.o1.userId });
  await session("client1", "ejad_track", { role: "client", requestId: r1.id });
  await session("client2", "ejad_track", { role: "client", requestId: r2.id });
  // رمز عميل صحيح موضوع في كوكي الموظفين
  cookie.crossed = "ejad_session=client1";

  server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, NODE_ENV: "production", CRON_SECRET: CRON, META_VERIFY_TOKEN: "verify", META_APP_SECRET: "app", SLA_INTERVAL_MINUTES: "0" }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("لم يبدأ الخادم");
});
afterAll(() => void server?.kill());

const pages = (dir: string) =>
  globSync(`src/app/${dir}/**/page.tsx`).map((f) => {
    const path = f.replaceAll("\\", "/").replace("src/app", "").replace(/\/page\.tsx$/, "");
    return path.replace("[id]", path.includes("requests") ? ids.req : ids.sentProp);
  });

test("كل صفحة إدارة أو مكتب ترفض الدور الخطأ وتفتح للدور الصحيح", async () => {
  const check = async (dir: string, ok: string, denied: string[]) => {
    const list = pages(dir);
    expect(list.length).toBeGreaterThan(4);
    await Promise.all(
      list.map(async (p) => {
        expect((await get(p, ok)).status, `${ok} ${p}`).toBe(200);
        for (const who of denied) {
          const r = await get(p, who);
          expect([r.status, r.headers.get("location")], `${who} ${p}`).toEqual([307, "/login"]);
          expect(await r.text(), `${who} ${p}`).not.toContain("زبون سري");
        }
      }),
    );
  };
  await check("admin", "admin", ["anon", "office1", "client1", "crossed"]);
  await check("partner", "office1", ["anon", "admin", "client1", "crossed"]);
});

test("كل صفحة وكل action محمي بنفسه، لا بالـ layout فقط", () => {
  for (const dir of ["admin", "partner"]) for (const f of globSync(`src/app/${dir}/**/{page,layout}.tsx`)) expect(readFileSync(f, "utf8"), f).toContain(`requireRole("${dir}")`);
  for (const [file, guard] of [["admin", /await admin\(\);/], ["partner", /await requireRole\("partner"\);/]] as const) {
    const fns = readFileSync(`src/app/actions/${file}.ts`, "utf8").split("export async function ").slice(1);
    expect(fns.length).toBeGreaterThan(3);
    for (const f of fns) expect(f.split("\n").slice(1, 2).join(""), `${file}: ${f.slice(0, 40)}`).toMatch(guard);
  }
});

test("مكتب لا يفتح عقار مكتب آخر", async () => {
  expect((await get(`/partner/properties/${ids.sentProp}`, "office1")).status).toBe(200);
  expect((await get(`/partner/properties/${ids.otherProp}`, "office1")).status).toBe(404);
});

test("HTML وحمولة React لا تحمل بيانات سرية لغير صاحبها", async () => {
  const secrets = [SECRET_ADDRESS, SECRET_OWNER, "0919998877", "مكتب الأول", "مكتب الثاني", "218911111111"];
  for (const [p, who] of [["/", "anon"], ["/listings", "anon"], ["/track", "client1"], ["/track", "client2"]]) {
    const html = await (await get(p, who)).text();
    for (const s of secrets) expect(html, `${who} ${p}`).not.toContain(s);
  }
  for (const p of ["/partner", "/partner/requests", "/partner/viewings"]) {
    const html = await (await get(p, "office1")).text();
    for (const s of ["زبون سري", "218921234567", SECRET_ADDRESS, "مكتب الثاني"]) expect(html, p).not.toContain(s);
  }
  expect(await (await get("/track", "client1")).text()).toContain("S-001");
  expect(await (await get("/track", "client2")).text()).not.toContain("S-001");
});

test("الصور: المائية لمن يحق له، والأصل للإدارة فقط", async () => {
  const s = async (img: string, who: string, q = "") => (await get(`/api/images/${ids[img]}${q}`, who)).status;
  expect(await s("sentImg", "admin")).toBe(200);
  expect(await s("sentImg", "admin", "?original")).toBe(200);
  expect(await s("sentImg", "office1")).toBe(200);
  expect(await s("sentImg", "client1")).toBe(200);
  expect(await s("publicImg", "anon")).toBe(200);
  for (const who of ["anon", "client2", "crossed"]) expect(await s("sentImg", who), who).toBe(404);
  for (const who of ["anon", "office1", "client1"]) expect(await s("otherImg", who), who).toBe(404);
  for (const who of ["anon", "office1", "client1"]) for (const i of ["sentImg", "publicImg"]) expect(await s(i, who, "?original"), `${who} ${i}`).toBe(404);
});

test("ملف PDF للإدارة وصاحب الطلب فقط", async () => {
  const s = async (who: string) => (await get(`/api/batches/${ids.batch}/pdf`, who)).status;
  expect([await s("admin"), await s("client1")]).toEqual([200, 200]);
  for (const who of ["anon", "office1", "client2", "crossed"]) expect(await s(who), who).toBe(404);
});

test("cron يحتاج السر", async () => {
  expect((await get("/api/cron/sla")).status).toBe(401);
  expect((await get("/api/cron/sla", "admin")).status).toBe(401);
  expect((await get("/api/cron/sla", "anon", { headers: { authorization: "Bearer x" } })).status).toBe(401);
  const r = await get("/api/cron/sla", "anon", { headers: { authorization: `Bearer ${CRON}` } });
  expect(await r.json()).toMatchObject({ overdue: expect.any(Number) });
});

test("Webhooks: رمز التحقق والتوقيع", async () => {
  const post = (path: string, body: object, secret: string) => {
    const raw = JSON.stringify(body);
    return get(path, "anon", { method: "POST", body: raw, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}` } });
  };
  for (const p of ["/api/webhooks/meta", "/api/webhooks/whatsapp"]) {
    const q = (t: string) => `${p}?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=42`;
    expect(await (await get(q("verify"))).text()).toBe("42");
    expect((await get(q("bad"))).status).toBe(403);
    expect((await post(p, {}, "bad")).status).toBe(401);
    expect((await get(p, "anon", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await post(p, {}, "app")).status).toBe(200);
  }
  await db.whatsappMessage.create({ data: { phone: "218911111119", template: "x", body: "x", status: "sent", waMessageId: "wamid.1" } });
  const status = (s: string) => post("/api/webhooks/whatsapp", { entry: [{ changes: [{ value: { statuses: [{ id: "wamid.1", status: s }] } }] }] }, "app");
  await status("read");
  await status("delivered");
  expect((await db.whatsappMessage.findUniqueOrThrow({ where: { waMessageId: "wamid.1" } })).status).toBe("read");
  // فشل الجلب يعيد 500 حتى تعيد Meta المحاولة، مع تنبيه للإدارة
  expect((await post("/api/webhooks/meta", { entry: [{ changes: [{ field: "leadgen", value: { leadgen_id: "777" } }] }] }, "app")).status).toBe(500);
  expect(await db.notification.count({ where: { dedupeKey: "lead-fail:777" } })).toBe(1);
});

test("أحداث Meta: PageView فقط ومع حد للمعدل", async () => {
  const send = (b: object) => get("/api/meta/event", "anon", { method: "POST", body: JSON.stringify(b), headers: { "x-forwarded-for": "9.9.9.9" } });
  const ok = { name: "PageView", eventId: randomUUID(), path: "/request" };
  expect((await send(ok)).status).toBe(204);
  expect((await send({ ...ok, name: "Lead" })).status).toBe(400);
  expect((await send({ ...ok, path: "https://evil.test" })).status).toBe(400);
  const codes = await Promise.all(Array.from({ length: 65 }, () => send(ok).then((r) => r.status)));
  expect(codes).toContain(429);
});

test("رابط المتابعة الخاص يفتح طلب صاحبه فقط، ومحاولاته محدودة", async () => {
  const open = (t: string, ip: string) => get(`/t/${t}`, "anon", { headers: { "x-forwarded-for": ip } });
  expect(ids.token).toMatch(/^[\w-]{32}$/);
  const ok = await open(ids.token, "8.8.8.1");
  expect([ok.status, ok.headers.get("location")]).toEqual([303, "/track"]);
  const session = ok.headers.get("set-cookie")!;
  expect(session).toMatch(/ejad_track=.*HttpOnly/i);
  const html = await (await get("/track", "anon", { headers: { cookie: session.split(";")[0] } })).text();
  expect(html).toContain("S-001");
  expect(html).not.toMatch(/\d+%/);

  const bad = await open("A".repeat(32), "8.8.8.2");
  expect([bad.headers.get("location"), bad.headers.get("set-cookie")]).toEqual(["/track?link=invalid", null]);
  // بعد استنفاد الحد يُرفض حتى الرمز الصحيح من العنوان نفسه
  await Promise.all(Array.from({ length: 30 }, (_, i) => open(`${"B".repeat(30)}${10 + i}`, "8.8.8.2")));
  expect((await open(ids.token, "8.8.8.2")).headers.get("location")).toBe("/track?link=invalid");
});

test("الميزات المعطلة: لا بوابة مكاتب ولا تكاملات، والنواة تعمل", async () => {
  await setSetting("features", { partnerPortal: false, periodClosing: false, whatsappApi: false, metaPixel: false });
  for (const p of ["/partner", "/partner/properties/new"]) expect((await get(p, "office1")).headers.get("location"), p).toBe("/login");
  expect((await get(`/api/images/${ids.sentImg}`, "office1")).status).toBe(404);
  const admin = await (await get("/admin", "admin")).text();
  expect(admin).not.toContain('href="/admin/integrations"');
  for (const p of pages("admin")) expect((await get(p, "admin")).status, p).toBe(200);
  const home = await (await get("/")).text();
  for (const s of ["رسوم بحث", "رسوم البحث", "دخول المكاتب", "3%"]) expect(home).not.toContain(s);
  expect(home).toContain("2% من قيمة الصفقة");
  const form = await (await get("/request")).text();
  expect(form).not.toContain("رسوم");
  expect(form).not.toContain("بنغازي");
  expect((await get(`/api/batches/${ids.batch}/pdf`, "client1")).status).toBe(200);
});
