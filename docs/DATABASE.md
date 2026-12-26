# مخطط قاعدة البيانات

PostgreSQL 16. المصدر هو `prisma/schema.prisma`، وملفات SQL المنفّذة في `prisma/migrations/`:

| الملف | المحتوى |
|---|---|
| `20261226000000_init` | الجداول والأنواع والفهارس |
| `20261226000100_integrity_guards` | توازن القيود، ثبات السجلات، إخفاء عقار المكتب |
| `20261226000200_libya_regions` | المستوى الجغرافي الأول `regions` وفهارس الربط |
| `20261226000300_domain_guards` | حدود القيم، الدينار أساساً، الحي يتبع المدينة |
| `20261226000400_stored_files` | الصور وPDF داخل القاعدة حين يكون `STORAGE=db` |
| `20261226000500_office_apartment` | نوع «شقة مكتبية» |
| `20261226000600_types_and_rent_terms` | أنواع إضافية، أكثر من نوع في الطلب، شروط الإيجار |
| `20261226000700_launch_mvp` | طرابلس وحدها مفعّلة، رمز المتابعة، جدية الطلب، موافقة المالك، حصة المكتب، الاحتياطي، التوزيع في حدود الكاش |

التطبيق: `npm run db:migrate`. لا تعدّل ملفاً طُبّق، بل أضف ملفاً جديداً.

## الجغرافيا
`regions` ← `cities` ← `areas`، والبيانات الأولى في `prisma/libya.ts`.

| المنطقة | المدن | أمثلة |
|---|---|---|
| المنطقة الغربية | 13 | طرابلس، قصر بن غشير، العزيزية، القره بوللي، ترهونة، الزاوية |
| الجبل الغربي | 21 | غريان، الأصابعة، ككلة، القلعة، يفرن، الرياينة |
| المنطقة الوسطى | 15 | مصراتة، زليتن، الخمس، مسلاتة، بني وليد، تاورغاء |
| المنطقة الشرقية | 28 | بنغازي، الأبيار، توكرة، قمينس، سلوق، المرج |
| المنطقة الجنوبية | 14 | سبها، البوانيس، براك الشاطئ، إدري، أوباري، الغريفة |

العقار والطلب يحملان `city_id` و`area_id`، ومشغّل في القاعدة يرفض حياً لا يتبع المدينة. المدينة أو الحي يُوقف (`active = false`) ولا يُحذف، فتبقى السجلات القديمة سليمة. في الإطلاق الأول كل المدن موقوفة عدا طرابلس. البلدة الصغيرة بلا أحياء معروفة لها خياران عامان («وسط المدينة» و«ضواحي المدينة») تُعدّل من الإعدادات.

## المجموعات

| المجموعة | الجداول |
|---|---|
| الدخول | `users`, `sessions`, `rate_limits`, `audit_log` |
| المرجعية | `regions`, `cities`, `areas`, `currencies`, `fx_rates`, `amenities`, `settings` |
| المكاتب والعقارات | `offices`, `office_areas`, `properties`, `property_amenities`, `property_images`, `code_sequences` |
| الطلبات | `buyers`, `buyer_requests`, `request_alt_areas`, `request_amenities`, `request_suggestions` |
| الإرسال | `dispatch_batches`, `dispatch_items`, `viewings` |
| المحاسبة | `accounts`, `journal_entries`, `journal_lines`, `invoices`, `vouchers`, `partners`, `settlements`, `settlement_shares` |
| التنبيه والتكامل | `notifications`, `whatsapp_messages_log`, `meta_events_log` |
| الملفات | `stored_files` |

```mermaid
erDiagram
  regions ||--o{ cities : ""
  cities ||--o{ areas : ""
  offices ||--o{ properties : "يرفع"
  areas ||--o{ properties : ""
  buyers ||--o{ buyer_requests : ""
  areas ||--o{ buyer_requests : ""
  buyer_requests ||--o{ dispatch_batches : ""
  dispatch_batches ||--o{ dispatch_items : ""
  properties ||--o{ dispatch_items : ""
  buyer_requests ||--o{ viewings : ""
  buyer_requests ||--o{ invoices : ""
  invoices ||--o{ vouchers : "تحصيل"
  journal_entries ||--|{ journal_lines : ""
  accounts ||--o{ journal_lines : ""
  journal_entries ||--o| invoices : ""
  journal_entries ||--o| vouchers : ""
  settlements ||--|{ settlement_shares : ""
  partners ||--o{ settlement_shares : ""
```

## العملة
- `LYD` هي الأساس وسعرها 1، بقيد في القاعدة. غيرها يُفعَّل بإدخال سعر.
- كل مبلغ يُحفظ بعملته مع `fx_rate_snapshot` وقت الإدخال، فتحديث السعر لا يمس القديم.
- المبالغ `DECIMAL(18,3)` لأن الدينار ألف درهم، والأسعار `DECIMAL(18,6)`.

## ما تفرضه القاعدة نفسها
هذه القواعد تعمل حتى لو جاء التعديل من خارج التطبيق.

| القاعدة | الجدول |
|---|---|
| مجموع المدين = مجموع الدائن بالدينار عند إتمام المعاملة، ولا قيد بلا أسطر | `journal_entries`, `journal_lines` |
| القيد لا يُعدّل ولا يُحذف | `journal_entries`, `journal_lines` |
| سجل الإرسال لا يُحذف، والسعر والوقت والنسبة ونص الفرق فيه ثابتة (إثبات العمولة) | `dispatch_batches`, `dispatch_items` |
| عقار المكتب يدخل بحالة `internal_matching` دائماً | `properties` |
| السعر والمساحة أكبر من صفر، والحد الأدنى لا يتجاوز الأعلى | `properties`, `buyer_requests` |
| الفرش وطريقة الدفع ومدة العقد للإيجار فقط، والأنواع الإضافية ثلاثة على الأكثر | `properties`, `buyer_requests` |
| الحي يتبع المدينة، والعملة مسجلة | `properties`, `buyer_requests` |
| عمولة البيع بين 1% و3%، وعمولة الإيجار شهران على الأكثر، وحصة المكتب لا تتجاوز العمولة، والمدفوع لا يتجاوز الفاتورة | `invoices` |
| المبلغ الموزع لا يتجاوز الكاش المتاح وقت التوزيع | `settlements` |
| الجلسة لموظف أو لطلب واحد، لا لهما معاً | `sessions` |
| حساب المكتب مرتبط بمكتب، وغيره لا | `users` |
| الهاتف لا يتكرر بين العملاء | `buyers` |

الربح لا يُوزّع مرتين لأن قيد التوزيع يصفّر حسابات الإيراد والمصروف، لذلك يجوز أكثر من توزيع في اليوم نفسه.

## حقول سرية
`properties.exact_address_secret` و`properties.owner_contact_secret` و`property_images.original` لا تخرج من الخادم إلا للإدارة، ويرى المكتب بيانات عقاره هو فقط. عند استخراج البيانات بـ SQL لمشاركتها استبعد هذه الأعمدة.
