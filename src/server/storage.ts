import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { UserError } from "./db";

/** تخزين محلي خاص. لاستعمال S3 أو R2 استبدل put/get فقط */
const ROOT = path.resolve(/* turbopackIgnore: true */ process.env.STORAGE_DIR ?? "./storage");
const safe = (key: string) => {
  if (!/^[a-z]+\/[\w-]+\.(webp|jpg|pdf)$/.test(key)) throw new Error("مفتاح تخزين غير صالح");
  return path.join(ROOT, key);
};
export async function put(key: string, data: Buffer) {
  const f = safe(key);
  await mkdir(path.dirname(f), { recursive: true });
  await writeFile(f, data);
  return key;
}
export const get = (key: string) => readFile(safe(key));

const MAX = 12 * 1024 * 1024;
let mark: Promise<Buffer> | undefined;
const logo = () => (mark ??= readFile(path.join(process.cwd(), "public/brand/logo-white.png")));

/** يعيد ترميز الصورة: يحذف بيانات الموقع EXIF، وينتج نسخة أصلية ونسخة بعلامة مائية */
export async function processImage(input: Buffer) {
  if (input.length > MAX) throw new UserError("حجم الصورة أكبر من 12 ميغابايت.");
  let base: Buffer;
  try {
    const img = sharp(input, { limitInputPixels: 60_000_000 });
    const { format } = await img.metadata();
    if (!["jpeg", "png", "webp", "heif", "avif"].includes(format ?? "")) throw new Error();
    base = await img.rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).webp({ quality: 84 }).toBuffer();
  } catch {
    throw new UserError("تعذرت قراءة إحدى الصور. استخدم JPG أو PNG أو WebP.");
  }
  const { width = 0, height = 0 } = await sharp(base).metadata();
  const overlay = await sharp(await logo())
    .resize({ width: Math.max(40, Math.round(width * 0.34)), height: Math.max(40, Math.round(height * 0.5)), fit: "inside" })
    .ensureAlpha()
    .composite([{ input: Buffer.from([0, 0, 0, 105]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: "dest-in" }])
    .png()
    .toBuffer();
  const marked = await sharp(base).composite([{ input: overlay, gravity: "center" }]).webp({ quality: 82 }).toBuffer();
  const id = randomUUID();
  return { original: await put(`original/${id}.webp`, base), watermarked: await put(`marked/${id}.webp`, marked) };
}
