// يجهّز أصول الهوية: نسخ الشعار الشفافة، العلامة المائية، والخطوط (ثمانية إن وُجد، وإلا IBM Plex Sans Arabic).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const src = "assets/brand";
const out = "public/brand";
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync("public/fonts", { recursive: true });

const trimmed = await sharp(`${src}/logo.png`).trim().png().toBuffer();
const { width, height } = await sharp(trimmed).metadata();
await sharp(trimmed).resize({ width: 640 }).png().toFile(`${out}/logo.png`);

const alpha = await sharp(trimmed).ensureAlpha().extractChannel(3).toBuffer();
for (const [name, color] of [["white", "#FFFFFF"], ["charcoal", "#222624"]]) {
  await sharp({ create: { width, height, channels: 3, background: color } })
    .joinChannel(alpha)
    .png()
    .toFile(`${out}/logo-${name}.png`);
}
// واجهة الفيلا من البانر دون النص المطبوع عليه
await sharp(`${src}/banner.png`).extract({ left: 150, top: 60, width: 780, height: 705 }).webp({ quality: 84 }).toFile(`${out}/hero.webp`);
await sharp(`${src}/profile.jpg`).resize(512, 512).png().toFile("src/app/icon.png");

const face = (family, file, weight, range) =>
  `@font-face{font-family:"${family}";src:url("/fonts/${file}") format("woff2");font-weight:${weight};font-display:swap;${range ? `unicode-range:${range};` : ""}}`;
const css = [];
const arabic = "U+0600-06FF,U+0750-077F,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF";
const plex = "node_modules/@fontsource/ibm-plex-sans-arabic/files";
for (const w of [400, 500, 600, 700]) {
  for (const s of ["arabic", "latin"]) {
    const f = `ibm-plex-sans-arabic-${s}-${w}-normal.woff2`;
    fs.copyFileSync(path.join(plex, f), `public/fonts/${f}`);
    css.push(face("IBM Plex Sans Arabic", f, w, s === "arabic" ? arabic : null));
  }
}
// ترتيب التصريح: اللاتيني بلا نطاق يأتي قبل العربي حتى يُقدَّم العربي لحروفه
css.sort((a, b) => Number(a.includes("unicode-range")) - Number(b.includes("unicode-range")));

let family = `"IBM Plex Sans Arabic"`;
const local = `${src}/thmanyah`;
if (fs.existsSync(local)) {
  const weights = { regular: 400, medium: 500, semibold: 600, bold: 700 };
  for (const f of fs.readdirSync(local).filter((f) => f.endsWith(".woff2"))) {
    const key = Object.keys(weights).sort((a, b) => b.length - a.length).find((k) => f.toLowerCase().includes(k));
    if (!key) continue;
    fs.copyFileSync(path.join(local, f), `public/fonts/${f}`);
    css.push(face("Thmanyah", f, weights[key]));
    family = `"Thmanyah","IBM Plex Sans Arabic"`;
  }
}
css.push(`:root{--brand-font:${family},"Tajawal",system-ui,sans-serif}`);
for (const f of ["src/styles/brand-fonts.css", "public/fonts/brand-fonts.css"]) fs.writeFileSync(f, `/* ملف مولّد: npm run brand */\n${css.join("\n")}\n`);
console.log(`brand ready, font: ${family}`);
