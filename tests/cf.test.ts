import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import sharp from "sharp";
import { afterAll, beforeAll, expect, onTestFailed, test } from "vitest";

const PORT = 3998;
const base = `http://localhost:${PORT}`;
const DIR = "/tmp/ejad-cf";
const PASSWORD = "cf-test-password";
let server: ChildProcess;
let browser: Browser;
let page: Page;
let log = "";

beforeAll(async () => {
  if (!existsSync(".open-next/worker.js")) throw new Error("شغّل npm run cf:build أولاً");
  if (!process.env.CHROME_PATH) throw new Error("اضبط CHROME_PATH");
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR);
  const vars = { APP_URL: base, APP_ENCRYPTION_KEY: randomBytes(32).toString("hex"), CRON_SECRET: "cron-test", SEED_ABDULRAHMAN_PASSWORD: PASSWORD, SEED_HAITHAM_PASSWORD: PASSWORD };
  server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--env-file", "/dev/null", "--port", String(PORT), "--persist-to", `${DIR}/state`, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { env: { ...process.env, WRANGLER_SEND_METRICS: "false", ...(process.env.PDF_NO_SANDBOX === "1" && { CI: "1" }) }, detached: true });
  server.stdout!.on("data", (d) => (log += d));
  server.stderr!.on("data", (d) => (log += d));
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: process.env.PDF_NO_SANDBOX === "1" ? ["--no-sandbox"] : [] });
  page = await browser.newPage();
  page.setDefaultTimeout(20000);
  await page.setViewport({ width: 1280, height: 900 });
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`لم يبدأ المحاكي\n${log.slice(-2000)}`);
});
afterAll(async () => {
  writeFileSync(`${DIR}/log.txt`, log);
  await browser?.close();
  // المحاكي يشغّل عمليات فرعية، فتُوقف مجموعته كلها
  if (server?.pid) process.kill(-server.pid);
});

const button = (text: string) => page.locator(`button ::-p-text(${text})`);
const see = (text: string) => page.waitForSelector(`main ::-p-text(${text})`, { timeout: 20000 });
const fill = (field: string, value: string) => page.locator(field.includes("[") ? field : `[name="${field}"]`).fill(value);
const pick = (name: string, value: string) => page.$eval(`input[name="${name}"][value="${value}"]`, (e) => (e as HTMLInputElement).click());
const area = async () => {
  await page.waitForFunction(() => [...document.querySelectorAll("option")].some((o) => o.text === "السراج"));
  await page.evaluate(() => {
    const o = [...document.querySelectorAll("option")].find((x) => x.text === "السراج")!;
    o.closest("select")!.setAttribute("data-area", o.value);
  });
  await page.select("[data-area]", await page.$eval("[data-area]", (s) => s.getAttribute("data-area")!));
};
const pdf = (href: string) => page.evaluate(async (u) => { const r = await fetch(u); return [r.status, r.headers.get("content-type"), new TextDecoder().decode((await r.arrayBuffer()).slice(0, 5))]; }, href);

test("من إضافة عقار بـ 12 صورة حتى تحصيل العمولة", async () => {
  onTestFailed(async () => console.log(page.url(), await page.$eval("body", (b) => b.innerText.slice(0, 1500)), log.slice(-3000)));
  await page.goto(`${base}/login`, { waitUntil: "networkidle0" });
  await fill("email", "abdulrahman@ejad.local");
  await fill("password", PASSWORD);
  await button("دخول").click();
  await page.waitForFunction(() => location.pathname === "/admin");

  // صورة بحجم كاميرا الهاتف فيها موقع التصوير
  const noise = Buffer.from(Uint8Array.from({ length: 800 * 600 * 3 }, () => Math.random() * 255));
  await sharp(noise, { raw: { width: 800, height: 600, channels: 3 } }).resize(4000, 3000).jpeg({ quality: 85 }).withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "32/1 53/1 0/1" } }).toFile(`${DIR}/p.jpg`);
  await page.goto(`${base}/admin/properties/new`, { waitUntil: "networkidle0" });
  await page.select('select[name="type"]', "apartment");
  await area();
  await fill("price", "400000");
  await fill("size", "150");
  await (await page.$('input[type="file"]'))!.uploadFile(...Array<string>(12).fill(`${DIR}/p.jpg`));
  await page.waitForFunction(() => document.querySelectorAll('img[alt^="صورة"]').length === 12, { timeout: 20000 });
  await button("حفظ العقار").click();
  await see("S-001");

  await page.goto(`${base}/admin/properties`, { waitUntil: "networkidle0" });
  await page.click('main a[href^="/admin/properties/"]:not([href$="/new"])');
  await page.waitForFunction(() => /properties\/[^/]{20,}$/.test(location.pathname));
  await see("S-001");
  const image = await page.$eval('main img[src^="/api/images/"]', (i) => (i as HTMLImageElement).src);
  const meta = await sharp(await page.evaluate(async (u) => btoa(String.fromCharCode(...new Uint8Array(await (await fetch(u)).arrayBuffer()).slice(0, 1e5))), image).then((b) => Buffer.from(b, "base64")), { failOn: "none" }).metadata();
  expect([meta.format, meta.exif, Math.max(meta.width!, meta.height!) <= 1800]).toEqual(["jpeg", undefined, true]);

  await page.goto(`${base}/admin/requests/new`, { waitUntil: "networkidle0" });
  await pick("type", "apartment");
  await area();
  await button("التالي").click();
  await fill('main input[inputmode="decimal"]', "450000");
  await button("التالي").click();
  await fill('input[autocomplete="name"]', "عميل المحاكي");
  await fill('input[type="tel"]', "0912345678");
  await button("حفظ الطلب").click();
  await page.waitForFunction(() => /requests\/[^/]{20,}$/.test(location.pathname));
  await button("بدء البحث").click();
  await page.locator('input[aria-label="اختيار S-001"]:enabled').click();
  await button("إرسال المحدد").click();
  await see("ملف PDF جاهز");
  await page.reload({ waitUntil: "networkidle0" });
  expect(await pdf(await page.$eval('a[href$="/pdf"]', (a) => (a as HTMLAnchorElement).href))).toEqual([200, "application/pdf", "%PDF-"]);

  await button("عمولة").click();
  await fill("dealAmount", "400000");
  await button("إصدار الفاتورة").click();
  await see("8,000");
  await page.goto(`${base}/admin/finance/invoices`, { waitUntil: "networkidle0" });
  await button("تحصيل").click();
  // معاملة تُلغى في منتصفها ثم أخرى تنجح: القاعدة رجعت كما كانت
  await fill("amount", "9000");
  await button("تسجيل القبض").click();
  await page.waitForSelector('[role="alert"]');
  await fill("amount", "8000");
  await button("تسجيل القبض").click();
  await see("مدفوعة");
});

test("بلا جلسة لا تُفتح لوحة الإدارة، والمسارات الداخلية ترفض السر الخطأ", async () => {
  expect((await fetch(`${base}/admin`, { redirect: "manual" })).status).toBe(307);
  expect((await fetch(`${base}/api/cron/setup`, { method: "POST", headers: { authorization: "Bearer x" } })).status).toBe(401);
  expect((await fetch(`${base}/api/cron/sla`, { headers: { authorization: "Bearer cron-test" } })).status).toBe(200);
});

test("طلبات متزامنة وأخرى مقطوعة لا توقف الموقع", async () => {
  const sla = (signal?: AbortSignal) => fetch(`${base}/api/cron/sla`, { headers: { authorization: "Bearer cron-test" }, signal }).then((r) => r.status);
  await Promise.allSettled(Array.from({ length: 40 }, (_, i) => sla(AbortSignal.timeout(1 + i * 2))));
  expect(await Promise.all(Array.from({ length: 20 }, () => sla()))).toEqual(Array(20).fill(200));
});
