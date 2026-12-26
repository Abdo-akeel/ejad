import "server-only";
import decodeJpeg, { init as initJpegDecode } from "@jsquash/jpeg/decode.js";
import encodeJpeg, { init as initJpegEncode } from "@jsquash/jpeg/encode.js";
import decodePng, { init as initPng } from "@jsquash/png/decode.js";
import decodeWebp, { init as initWebp } from "@jsquash/webp/decode.js";
import resizeRgba, { initResize } from "@jsquash/resize";
import { UserError } from "./error";
import { host } from "./runtime";

/** أكبر ضلع محفوظ. نموذج العقار يصغّر الصور إلى المقاس نفسه قبل رفعها */
const SIDE = 1800;
/** نسخة ملف PDF، وفيه حتى 32 صورة */
const SMALL = 1000;
const MAX_BYTES = 12 * 1024 * 1024;
/** ذاكرة الخادم المجاني 128 ميغابايت، وكل ميغابكسل يأخذ منها نحو 8 */
const MAX_PIXELS = 5_000_000;

type Pixels = { data: Uint8ClampedArray; width: number; height: number };
// المكتبات تبني ImageData، وهو غير موجود خارج المتصفح
globalThis.ImageData ??= class {
  constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
} as unknown as typeof ImageData;

let ready: Promise<unknown> | undefined;
const load = () =>
  (ready ??= Promise.all([
    initJpegDecode(host().wasm("jpegDecode")),
    initJpegEncode(host().wasm("jpegEncode")),
    initWebp(host().wasm("webpDecode")),
    initPng(host().wasm("png")),
    initResize(host().wasm("resize")),
  ]));

/** النوع والأبعاد من ترويسة الملف، قبل أن تُحجز ذاكرة لفكّه */
export function probe(b: Buffer): { type: "jpeg" | "png" | "webp"; width: number; height: number } | null {
  if (b.length < 32) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { type: "png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8X") return { type: "webp", width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    if (kind === "VP8 ") return { type: "webp", width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8L") return { type: "webp", width: (b.readUInt32LE(21) & 0x3fff) + 1, height: ((b.readUInt32LE(21) >>> 14) & 0x3fff) + 1 };
    return null;
  }
  if (b.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) i++;
    else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: "jpeg", height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    else i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

const bytes = (b: Buffer) => new Uint8Array(b).buffer;
const fit = async (p: Pixels, w: number, h: number): Promise<Pixels> => {
  const k = Math.min(1, w / p.width, h / p.height);
  return k === 1 ? p : resizeRgba(p as ImageData, { width: Math.max(1, Math.round(p.width * k)), height: Math.max(1, Math.round(p.height * k)), method: "catrom", linearRGB: false });
};
const jpeg = async (p: Pixels, quality: number) => Buffer.from(await encodeJpeg(p as ImageData, { quality, progressive: false }));

/** يضع over فوق base عند نقطة، بشفافية إضافية opacity */
function blend(base: Pixels, over: Pixels, left: number, top: number, opacity: number) {
  for (let y = 0; y < over.height; y++)
    for (let x = 0; x < over.width; x++) {
      const o = (y * over.width + x) * 4;
      const a = (over.data[o + 3] / 255) * opacity;
      if (!a) continue;
      const d = ((y + top) * base.width + x + left) * 4;
      for (let c = 0; c < 3; c++) base.data[d + c] = base.data[d + c] * (1 - a) + over.data[o + c] * a;
    }
}

let logo: Promise<Pixels> | undefined;

/**
 * يفك الصورة إلى بكسلات ثم يرمّزها من جديد، فلا ينتقل من الملف الأصلي EXIF ولا GPS ولا أي بيانات أخرى:
 * موقع التصوير يكشف العنوان. الاتجاه يُطبَّق على البكسلات قبل ذلك.
 */
export async function cleanImage(input: Buffer) {
  if (input.length > MAX_BYTES) throw new UserError("حجم الصورة أكبر من 12 ميغابايت.");
  const info = probe(input);
  if (!info) throw new UserError("تعذرت قراءة إحدى الصور. استخدم JPG أو PNG أو WebP.");
  if (info.width * info.height > MAX_PIXELS) throw new UserError("تعذر تصغير إحدى الصور على جهازك. جرّب متصفحاً أحدث، أو صغّرها ثم ارفعها.");
  await load();
  let p: Pixels;
  try {
    p = await { jpeg: () => decodeJpeg(bytes(input), { preserveOrientation: true }), png: () => decodePng(bytes(input)), webp: () => decodeWebp(bytes(input)) }[info.type]();
  } catch {
    throw new UserError("تعذرت قراءة إحدى الصور. استخدم JPG أو PNG أو WebP.");
  }
  p = await fit(p, SIDE, SIDE);
  // JPEG بلا شفافية: الشفاف يصبح أبيض
  if (info.type !== "jpeg") for (let i = 0; i < p.data.length; i += 4) for (let c = 0, a = p.data[i + 3] / 255; c < 3; c++) p.data[i + c] = p.data[i + c] * a + 255 * (1 - a);
  const original = await jpeg(p, 84);
  const mark = await fit(await (logo ??= host().asset("brand/logo-white.png").then((b) => decodePng(bytes(Buffer.from(b))))), Math.max(40, p.width * 0.34), Math.max(40, p.height * 0.5));
  if (mark.width <= p.width && mark.height <= p.height) blend(p, mark, (p.width - mark.width) >> 1, (p.height - mark.height) >> 1, 105 / 255);
  return { original, watermarked: await jpeg(p, 82), small: await jpeg(await fit(p, SMALL, SMALL), 78) };
}
