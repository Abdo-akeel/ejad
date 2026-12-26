import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { db } from "./db";
import { toPublicProperty } from "./dto";
import { get, put } from "./storage";
import { budgetText, CATEGORY, LEGAL, matchText, PURPOSE, PURPOSE_OFFER, rentRows, TYPE, wantedLabel } from "@/lib/labels";
import { fmtDate, money } from "@/lib/format";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ltr = (s: unknown) => `<bdi dir="ltr">${esc(s)}</bdi>`;
const asset = (p: string) => readFile(path.join(process.cwd(), "public", p));
const uri = (b: Buffer, mime: string) => `data:${mime};base64,${b.toString("base64")}`;

export const MARK = `<svg viewBox="0 0 597 552" fill="none"><g fill="currentColor"><path id="c" d="M0 219V68A68 68 0 0 1 68 0H229V80H80V219Z"/><path d="M597 219V68A68 68 0 0 0 529 0H368V80H517V219Z"/><path d="M0 333V484A68 68 0 0 0 68 552H229V472H80V333Z"/><path d="M597 333V484A68 68 0 0 1 529 552H368V472H517V333Z"/></g><path fill="#D8CEC0" d="M298.500 178 396 276 298.500 374 201 276Z"/></svg>`;

async function fonts() {
  const css = await readFile(path.join(process.cwd(), "src/styles/brand-fonts.css"), "utf8");
  const files = [...new Set([...css.matchAll(/\/fonts\/([\w.-]+)/g)].map((m) => m[1]))];
  let out = css;
  for (const f of files) out = out.replaceAll(`/fonts/${f}`, uri(await asset(`fonts/${f}`), "font/woff2"));
  return out;
}

/** بيانات الملف: السعر من لقطة الإرسال، والعقار من الحقول العامة فقط */
export async function offerHtml(batchId: string) {
  const b = await db.dispatchBatch.findUniqueOrThrow({
    where: { id: batchId },
    select: {
      sentAt: true,
      note: true,
      request: { select: { trackingCode: true, purpose: true, category: true, type: true, altTypes: true, budgetMax: true, budgetPeriod: true, currency: true, buyer: { select: { name: true } }, city: { select: { name: true } }, area: { select: { name: true } } } },
      items: {
        orderBy: { matchScore: "desc" },
        select: {
          matchScore: true,
          matchDiff: true,
          priceSnapshot: true,
          currency: true,
          property: {
            select: {
              id: true, code: true, purpose: true, category: true, type: true, price: true, currency: true, size: true, rooms: true, bathrooms: true, floor: true, furnished: true, rentPayment: true, leaseMonths: true, legalStatus: true, highlights: true, description: true,
              city: { select: { name: true } },
              area: { select: { name: true } },
              amenities: { select: { amenity: { select: { name: true } } }, orderBy: { amenity: { sort: "asc" } } },
              images: { select: { id: true, watermarked: true }, orderBy: { sort: "asc" }, take: 4 },
            },
          },
        },
      },
    },
  });
  const r = b.request;
  const pages = await Promise.all(
    b.items.map(async (i, n) => {
      const p = toPublicProperty(i.property);
      const imgs = await Promise.all(i.property.images.map(async (im) => uri(await sharp(await get(im.watermarked)).resize({ width: 1100, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer(), "image/jpeg")));
      const spec = [
        ["المساحة", `${ltr(p.size)} م²`],
        p.rooms != null && ["الغرف", ltr(p.rooms)],
        p.bathrooms != null && ["الحمامات", ltr(p.bathrooms)],
        p.floor != null && ["الطابق", p.floor === 0 ? "أرضي" : ltr(p.floor)],
        ...rentRows(p),
        p.legalStatus && ["الوضع القانوني", LEGAL[p.legalStatus]],
        ["التصنيف", CATEGORY[p.category]],
      ].filter(Boolean) as [string, string][];
      return `<section class="page offer">
        <header><span class="mk">${MARK}</span><span>عرض ${ltr(n + 1)} من ${ltr(b.items.length)}</span></header>
        <div class="gallery n${imgs.length}">${imgs.length ? imgs.map((s) => `<img src="${s}">`).join("") : `<div class="noimg">${MARK}<p>الصور متاحة عند الطلب</p></div>`}</div>
        <div class="head"><div><p class="code">${ltr(p.code)}</p><h2>${TYPE[p.type]} ${PURPOSE_OFFER[p.purpose]}</h2><p class="where">${esc(p.city)}، ${esc(p.area)}</p></div></div>
        <p class="fit">${esc(matchText(i.matchDiff, i.matchScore))}</p>
        <p class="price">${ltr("")}${esc(money(String(i.priceSnapshot), i.currency))}${p.purpose === "rent" ? " <small>شهرياً</small>" : ""}</p>
        <dl>${spec.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        ${p.amenities.length ? `<ul class="am">${p.amenities.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
        ${p.highlights ? `<p class="hl">${esc(p.highlights)}</p>` : ""}
        <footer><span>للمعاينة اذكر الكود ${ltr(p.code)}</span><span>إيجاد للوساطة العقارية</span></footer>
      </section>`;
    }),
  );
  const logo = uri(await sharp(await asset("brand/logo.png")).png().toBuffer(), "image/png");
  const want = [`${PURPOSE[r.purpose]} ${wantedLabel(r)}`, [r.city?.name, r.area?.name].filter(Boolean).join("، "), r.budgetMax && `الميزانية حتى ${budgetText(r)}`].filter(Boolean) as string[];
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>عروض إيجاد ${esc(r.trackingCode)}</title><style>${await fonts()}
  @page{size:A4;margin:0}*{box-sizing:border-box;margin:0}body{font-family:var(--brand-font);color:#222624;font-size:12pt;line-height:1.7;-webkit-print-color-adjust:exact}
  .page{width:210mm;height:296.8mm;padding:16mm;position:relative;overflow:hidden;break-after:page}.page:last-child{break-after:auto}
  .cover{background:#F7F4EE;display:flex;flex-direction:column;justify-content:space-between}.cover .logo{width:62mm;align-self:center;margin-top:22mm}
  .cover h1{font-size:30pt;line-height:1.35;color:#46513B;font-weight:700}.cover .to{font-size:14pt;margin-top:4mm}.want{border-top:.4mm solid #D8CEC0;padding-top:6mm;margin-top:8mm;display:grid;gap:1.5mm}
  .cover .meta{display:flex;justify-content:space-between;font-size:10.5pt;border-top:.4mm solid #D8CEC0;padding-top:5mm}
  header,footer{display:flex;justify-content:space-between;align-items:center;font-size:10pt;color:#46513B}header{margin-bottom:7mm}.mk svg{width:9mm;display:block;color:#46513B}
  .gallery{height:104mm;display:grid;gap:2.5mm;grid-template-columns:2fr 1fr;grid-auto-rows:1fr}.gallery img{width:100%;height:100%;object-fit:cover;border-radius:2mm;min-height:0}
  .gallery.n0,.gallery.n1{grid-template-columns:1fr}.gallery.n2{grid-template-columns:1fr 1fr}.gallery.n3 img:first-child{grid-row:span 2}.gallery.n4 img:first-child{grid-row:span 3}
  .noimg{background:#F7F4EE;border-radius:2mm;display:grid;place-content:center;justify-items:center;gap:4mm}.noimg svg{width:26mm;color:#46513B}
  .head{display:flex;justify-content:space-between;align-items:flex-start;margin-top:8mm}.code{font-weight:600;color:#46513B}h2{font-size:21pt;line-height:1.4}.where{font-size:12.5pt}
  .fit{background:#F7F4EE;border-radius:2mm;padding:1.5mm 4mm;margin-top:2.5mm;font-weight:600;color:#46513B;font-size:11.5pt;line-height:1.5;max-height:14mm;overflow:hidden}
  .price{font-size:19pt;font-weight:700;color:#46513B;margin:4mm 0 5mm}.price small{font-size:11pt;font-weight:400}
  dl{display:grid;grid-template-columns:repeat(3,1fr);border-top:.4mm solid #D8CEC0}dl div{padding:2.6mm 0;border-bottom:.4mm solid #D8CEC0}dt{font-size:9.5pt}dd{font-weight:600}
  .am{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:2mm;margin-top:5mm}.am li{background:#F7F4EE;border-radius:1.5mm;padding:.8mm 3mm;font-size:10.5pt}.hl{margin-top:4mm;max-height:20mm;overflow:hidden}
  .offer footer{position:absolute;inset:auto 16mm 10mm;border-top:.4mm solid #D8CEC0;padding-top:3.5mm}</style></head><body>
  <section class="page cover"><img class="logo" src="${logo}">
    <div><h1>عقارات اخترناها<br>وفق طلبك</h1><p class="to">إلى ${esc(r.buyer.name)}</p><div class="want">${want.map((w) => `<p>${esc(w)}</p>`).join("")}</div>${b.note ? `<p style="margin-top:6mm">${esc(b.note)}</p>` : ""}</div>
    <div class="meta"><span>رمز المتابعة ${ltr(r.trackingCode)}</span><span>${esc(fmtDate(b.sentAt))}</span><span>بحث منظم | وساطة واضحة</span></div></section>
  ${pages.join("")}</body></html>`;
}

export async function renderPdf(html: string) {
  const { default: puppeteer } = await import("puppeteer-core");
  const executablePath = process.env.CHROME_PATH;
  if (!executablePath) throw new Error("CHROME_PATH غير مضبوط");
  // المهلة طويلة لأن الخوادم الصغيرة تشغّل المتصفح ببطء
  const timeout = 120_000;
  const browser = await puppeteer.launch({ executablePath, headless: true, timeout, args: ["--disable-dev-shm-usage", "--disable-gpu", ...(process.env.PDF_NO_SANDBOX === "1" ? ["--no-sandbox"] : [])] });
  try {
    const page = await browser.newPage();
    // الملف مكتفٍ بذاته: لا سكربتات ولا طلبات شبكة من داخل المستند
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (q) => (/^(data|about):/.test(q.url()) ? q.continue() : q.abort()));
    await page.setContent(html, { waitUntil: "load", timeout });
    await page.evaluateHandle("document.fonts.ready").catch(() => {});
    return Buffer.from(await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true, timeout }));
  } finally {
    await browser.close();
  }
}

export async function generateBatchPdf(batchId: string) {
  const key = await put(`pdf/${batchId}.pdf`, await renderPdf(await offerHtml(batchId)));
  await db.dispatchBatch.update({ where: { id: batchId }, data: { pdfPath: key } });
  return key;
}
