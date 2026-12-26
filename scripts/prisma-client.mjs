// يولّد عميل Prisma ثم يفصل مترجم الاستعلامات إلى ملف wasm مستقل: Cloudflare يمنع إنشاء WebAssembly من نص وقت التشغيل.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "generate"], { stdio: "inherit" });

const file = "src/generated/prisma/internal/class.ts";
const code = readFileSync(file, "utf8");
const m = /getQueryCompilerWasmModule: async \(\) => \{\s*const \{ wasm \} = await import\("(@prisma\/client\/runtime\/[^"]+)"\)\s*return await decodeBase64AsWasm\(wasm\)\s*\}/.exec(code);
if (!m) throw new Error("تغيّر شكل عميل Prisma المولّد. راجع scripts/prisma-client.mjs");
const { wasm } = await import(m[1]);
writeFileSync("src/generated/prisma.wasm", Buffer.from(wasm, "base64"));
writeFileSync(file, code.replace(m[0], 'getQueryCompilerWasmModule: async () => globalThis.__ejadHost!.wasm("prisma")').replace(/async function decodeBase64AsWasm[\s\S]*?\n\}\n/, ""));
// لا ملفات ولا __dirname على Cloudflare، والعميل لا يحتاجه
const client = "src/generated/prisma/client.ts";
writeFileSync(client, readFileSync(client, "utf8").replace(/^import \* as path .*\nimport \{ fileURLToPath \}.*\nglobalThis\['__dirname'\].*\n/m, ""));
