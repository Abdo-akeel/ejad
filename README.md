# إيجاد للوساطة العقارية

منصة وساطة بالتسويق العكسي: العميل يرسل مواصفاته، والإدارة تطابقها مع عقارات المكاتب الشريكة وترسل المناسب فقط. تغطي ليبيا كلها، وعملتها الأساسية الدينار الليبي.

- القواعد الملزمة للكود: `CLAUDE.md`
- مخطط قاعدة البيانات: `docs/DATABASE.md`
- المواصفات الأصلية: `docs/SPEC.md` و`docs/project-brief.md`

## تجربته على جهازك
يحتاج [Node.js 22](https://nodejs.org) أو أحدث فقط. قاعدة البيانات تأتي معه.

- **Windows:** ضع المجلد في مسار إنجليزي مثل `C:\ejad`، ثم انقر مرتين على `start.bat`.
- **Mac:** من الطرفية داخل المجلد: `./start.command`
- **أي نظام:** `npm run local`

أول مرة تأخذ بضع دقائق وتحتاج إنترنت. بعدها يفتح الموقع على `http://localhost:3000`، وتظهر بيانات الدخول في النافذة نفسها. البيانات محفوظة في `.local`، ومن حذف هذا المجلد يبدأ من جديد. لقاعدة بلا بيانات تجريبية: `npm run local -- --empty` في أول تشغيل. هذا الوضع للتجربة فقط ولا يفتح إلا من الجهاز نفسه.

## نسخة تجريبية مجانية برابط (Render)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Abdo-akeel/ejad)

1. اضغط الزر وسجّل الدخول بحساب GitHub.
2. اكتب كلمات المرور الثلاث التي يطلبها: عبدالرحمن، هيثم، والمكتب التجريبي. اجعلها قوية لأن الرابط عام.
3. اضغط Apply وانتظر انتهاء البناء. الرابط يظهر أعلى صفحة خدمة `ejad-demo`.

الدخول من `/login`: ‏`abdulrahman@ejad.local` و`haitham@ejad.local`، والمكتب `tripoli@demo.ejad`.

للتجربة فقط: الموقع ينام بعد 15 دقيقة خمول ويستيقظ ببطء، وقاعدة البيانات المجانية تنتهي بعد 30 يوماً. لا تدخل بيانات عملاء حقيقيين. الإعداد في `render.yaml` و`Dockerfile` و`scripts/hosted.mjs`.

## التشغيل للتطوير
يحتاج Node 22 وPostgreSQL 16 وChrome أو Chromium.

```bash
createdb ejad && createdb ejad_test
cp .env.example .env      # اضبط روابط القاعدة، وولّد APP_ENCRYPTION_KEY وCRON_SECRET
npm ci
npm run db:migrate
npx prisma generate
npm run db:seed           # يطبع كلمتي مرور عبدالرحمن وهيثم مرة واحدة، فاحفظهما
npm run dev
```

بيانات تجريبية لقاعدة فارغة فقط: `npm run db:demo`. يرفض العمل إن وجد عقارات أو طلبات. **لا تشغّله على قاعدة الإنتاج.**

| الصفحة | لمن |
|---|---|
| `/` و`/request` و`/listings` و`/track` | العميل |
| `/login` ثم `/partner` | المكتب الشريك |
| `/login` ثم `/admin` | عبدالرحمن وهيثم |

## الفحوص
```bash
npm run typecheck && npm test && npm run build && npm run test:http
```
- `npm test`: المطابقة والمحاسبة والعزل وقيود قاعدة البيانات.
- `npm run test:http`: يشغّل البناء الجاهز ويتأكد أن الدور الخطأ مرفوض في كل صفحة ورابط. يحتاج `npm run build` قبله.
- كلاهما يمسح قاعدة `TEST_DATABASE_URL`، ويرفض أي قاعدة لا ينتهي اسمها بـ `_test`.

## النشر على خادم
يحتاج خادماً دائماً (VPS) لأن الصور وملفات PDF تُحفظ على القرص ويُشغَّل Chrome لتوليد الملفات. لا يصلح لاستضافة serverless كما هو.

1. اضبط `.env` كما في الجدول بالأسفل، ثم:
   ```bash
   npm ci && npx prisma generate && npm run db:migrate && npm run db:seed && npm run build && npm start
   ```
   `db:seed` آمن للتكرار ولا يغيّر كلمات المرور الموجودة.
2. ضع أمامه خادماً وسيطاً (Nginx أو Caddy) بشهادة HTTPS. إعداد Nginx المطلوب:
   ```nginx
   client_max_body_size 40m;                       # رفع صور العقار
   location / {
     proxy_pass http://127.0.0.1:3000;
     proxy_set_header Host $host;
     proxy_set_header X-Forwarded-Proto $scheme;
     proxy_set_header X-Forwarded-For $remote_addr; # استبدال لا إضافة
     proxy_read_timeout 120s;
   }
   ```
   حد محاولات الدخول يعتمد على `X-Forwarded-For`. إن مرّرته كما وصل من الزائر استطاع تزويره، لذلك لا تفتح المنفذ 3000 للإنترنت.
3. شغّله بمدير خدمات (systemd أو pm2) ليعود بعد إعادة التشغيل.
4. النسخ الاحتياطي اليومي يشمل ثلاثة أشياء معاً: القاعدة (`pg_dump`)، ومجلد `STORAGE_DIR`، وقيمة `APP_ENCRYPTION_KEY`. احفظ المفتاح في مكان منفصل.

عند كل تحديث: `npm ci && npm run db:migrate && npm run build` ثم أعد تشغيل الخدمة.

### متغيرات البيئة
| المتغير | مطلوب | ملاحظة |
|---|---|---|
| `DATABASE_URL` | نعم | |
| `APP_URL` | نعم | يبدأ بـ `https` وبلا شرطة أخيرة. يظهر في رسائل العملاء |
| `APP_ENCRYPTION_KEY` | نعم | `openssl rand -hex 32`. تغييره يبطل رموز Meta المحفوظة |
| `CHROME_PATH` | نعم | لتوليد PDF |
| `STORAGE_DIR` | نعم | مجلد دائم |
| `STORAGE` | لا | `db` يحفظ الصور وملفات PDF في القاعدة، لاستضافة بقرص مؤقت |
| `CRON_SECRET` | للـ cron الخارجي | بدونه يبقى `/api/cron/sla` مغلقاً |
| `SLA_INTERVAL_MINUTES` | لا | الافتراضي 15. الخادم يفحص المتأخرات بنفسه |
| `PDF_NO_SANDBOX` | لا | `1` فقط داخل حاوية بصلاحية root |
| `SEED_*` | لا | بريد وكلمة مرور الشريكين عند التأسيس |
| `META_APP_SECRET`, `META_VERIFY_TOKEN` | لروابط Webhook | بدونهما يُرفض كل ما يصل |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | لا | بدونهما يظهر زر `wa.me` برسالة جاهزة |

### فحص المتأخرات من cron خارجي (اختياري)
```
*/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://DOMAIN/api/cron/sla
```

## Meta
1. من `/admin/integrations` أدخل Pixel ID وCAPI Access Token وPage Access Token. تُحفظ مشفّرة ولا تُعرض بعدها.
2. في تطبيق Meta أضف Webhook:
   - Page، الحقل `leadgen`: ‏`https://DOMAIN/api/webhooks/meta`
   - WhatsApp، الحقل `messages`: ‏`https://DOMAIN/api/webhooks/whatsapp`
   - رمز التحقق هو قيمة `META_VERIFY_TOKEN`.
3. جرّب الأحداث بـ Test Event Code، ثم أفرغ خانته قبل التشغيل الفعلي.

## قوالب واتساب المطلوب اعتمادها
أنشئها في WhatsApp Manager بالاسم نفسه، واللغة العربية (`ar`)، والفئة Utility، وعدد المتغيرات نفسه. استبدل `DOMAIN` برابط الموقع. مصدرها `TEMPLATES` في `src/server/whatsapp.ts`، فإن غيّرت النص غيّره في المكانين.

| الاسم | النص |
|---|---|
| `ejad_request_received` | أهلاً {{1}}، استلمنا طلبك في إيجاد للوساطة العقارية. رمز المتابعة: {{2}}. تابع العروض من هنا: https://DOMAIN/track |
| `ejad_offers_ready` | أهلاً {{1}}، جهزنا لك {{2}} من العروض المطابقة لطلبك {{3}}. التفاصيل والرد من هنا: https://DOMAIN/track |
| `ejad_viewing_confirmed` | أهلاً {{1}}، تأكد موعد معاينة العقار {{2}}: {{3}}. إيجاد للوساطة العقارية. |
| `ejad_office_viewing` | السادة {{1}}، لديكم موعد معاينة مؤكد للعقار {{2}}: {{3}}. إيجاد للوساطة العقارية. |

القالب `ejad_offers_ready` يحتاج ترويسة من نوع Document لأنه يحمل ملف PDF. قد تشترط Meta ألا ينتهي النص برابط أو متغير، فأضف جملة ختامية إن رُفض، وحدّث الكود معها.

## قرارات تحتاج اعتماد الشريكين
- **قائمة المدن والأحياء** (`prisma/libya.ts`): من معرفة عامة لا من سجل رسمي. راجعها وعدّلها من `/admin/settings`.
- **أوزان المطابقة ومهل المتابعة**: قيم مقترحة، تُعدّل من الإعدادات.
- USD وEUR معطلتان حتى تُدخل الإدارة سعر الصرف.
- المكتب يرى ميزانية مقرّبة لأعلى لا الرقم الدقيق، ويرى الطلب بعد بدء البحث فقط.
- عقار المكتب لا يُرسل لعميل قبل أن تراجعه الإدارة.
- العميل يدخل برمز المتابعة مع آخر 4 أرقام من هاتفه.

## لم يُتحقق منه
- المخطط صُمم من المواصفات لأن مخطط SQL الأصلي لم يصل.
- `npm audit` كان يعرض تنبيهات من أدوات سطر أوامر Prisma 7، لا من كود يصل إلى الزائر. راجعها عند كل تحديث.
- التكامل الفعلي مع Meta وواتساب، لأنه يحتاج حساباتكم. المختبر هو التحقق من التوقيع وتحديث الحالات والبديل `wa.me`.
- ترخيص خط ثمانية. ملفاته غير مرفقة، والمستخدم الآن IBM Plex Sans Arabic. بعد التأكد من ترخيص الويب ضعها في `assets/brand/thmanyah/` ثم `npm run brand`.
- المتطلبات القانونية لمزاولة الوساطة وتحصيل الرسوم في ليبيا.
