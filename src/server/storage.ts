import "server-only";
import { randomUUID } from "node:crypto";
import { cleanImage } from "./image";
import { host } from "./runtime";

const safe = (key: string) => {
  if (!/^[a-z]+\/[\w-]+\.(jpg|pdf)$/.test(key)) throw new Error("مفتاح تخزين غير صالح");
  return key;
};
export async function put(key: string, data: Uint8Array) {
  await host().put(safe(key), data);
  return key;
}
export const get = async (key: string) => Buffer.from(await host().get(safe(key)));

/** نسخة ملف PDF من مفتاح النسخة المعلَّمة */
export const smallKey = (watermarked: string) => watermarked.replace(/^marked\//, "small/");

/** ينظّف الصورة ويضع العلامة المائية ثم يحفظ النسخ الثلاث */
export async function processImage(input: Buffer) {
  const { original, watermarked, small } = await cleanImage(input);
  const id = randomUUID();
  await put(`small/${id}.jpg`, small);
  return { original: await put(`original/${id}.jpg`, original), watermarked: await put(`marked/${id}.jpg`, watermarked) };
}
