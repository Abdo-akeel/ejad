import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export async function hashPassword(p: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await scryptAsync(p, salt, 64)).toString("base64")}`;
}
export async function verifyPassword(p: string, stored: string) {
  const [s, h] = stored.split(".");
  if (!s || !h) return false;
  const expected = Buffer.from(h, "base64");
  return timingSafeEqual(await scryptAsync(p, Buffer.from(s, "base64"), 64), expected);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** رمز تتبع عشوائي بنحو 40 بت، بلا حروف ملتبسة */
export function newTrackingCode() {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `EJ-${part()}-${part()}`;
}

/** رمز رابط المتابعة الخاص: 192 بت، لا يُخمَّن */
export const newTrackingToken = () => randomBytes(24).toString("base64url");
export const isTrackingToken = (t: string) => /^[\w-]{32,64}$/.test(t);

function key() {
  const k = process.env.APP_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error("APP_ENCRYPTION_KEY يجب أن يكون 64 خانة hex");
  return Buffer.from(k, "hex");
}
export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), body].map((x) => (typeof x === "string" ? x : x.toString("base64"))).join(":");
}
export function decrypt(stored: string) {
  const [, iv, tag, body] = stored.split(":");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8");
}

export function safeEqual(a: string, b: string) {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}
/** يتحقق من X-Hub-Signature-256 الذي ترسله Meta */
export function verifyMetaSignature(raw: string, header: string | null, secret: string | undefined) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  return safeEqual(header.slice(7), createHmac("sha256", secret).update(raw).digest("hex"));
}
