// بوابة Cloudflare: تمرر كل طلب إلى حاوية واحدة فيها الموقع كاملاً (Dockerfile)، وتبقيها مستيقظة بفحص المتأخرات.
import { Container, getContainer } from "@cloudflare/containers";

const SECRETS = ["DATABASE_URL", "APP_ENCRYPTION_KEY", "CRON_SECRET"];
const OPTIONAL = ["SEED_ABDULRAHMAN_PASSWORD", "SEED_HAITHAM_PASSWORD", "META_APP_SECRET", "META_VERIFY_TOKEN", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"];
const missing = (env) => SECRETS.filter((k) => !env[k]);

export class EjadContainer extends Container {
  defaultPort = 3000;
  sleepAfter = "30m";
  enableInternet = true;
  constructor(ctx, env) {
    super(ctx, env);
    this.envVars = {
      APP_URL: env.APP_URL,
      STORAGE: "db", // قرص الحاوية مؤقت، فالصور وملفات PDF في القاعدة
      SLA_INTERVAL_MINUTES: "0", // الفحص من scheduled أدناه
      NODE_OPTIONS: "--max-old-space-size=400",
      ...Object.fromEntries([...SECRETS, ...OPTIONAL].filter((k) => env[k]).map((k) => [k, env[k]])),
    };
  }
}

const app = (env) => getContainer(env.EJAD, "main");

export default {
  async fetch(request, env) {
    if (missing(env).length) {
      console.error("أسرار غير مضبوطة:", missing(env).join(", "));
      return new Response("الموقع قيد التجهيز.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    const url = new URL(request.url);
    if (url.protocol === "http:") return Response.redirect(request.url.replace("http:", "https:"), 301);
    const headers = new Headers(request.headers);
    // استبدال لا إضافة: حد المحاولات يعتمد على هذه القيمة، والزائر يستطيع تزوير ما يرسله هو
    headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") ?? "unknown");
    headers.delete("x-real-ip");
    headers.set("x-forwarded-proto", "https");
    headers.set("x-forwarded-host", url.host);
    return app(env).fetch(new Request(request, { headers }));
  },
  async scheduled(_event, env) {
    if (missing(env).length) return;
    const res = await app(env).fetch(new Request(`${env.APP_URL}/api/cron/sla`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } }));
    if (!res.ok) throw new Error(`sla ${res.status}`);
  },
};
