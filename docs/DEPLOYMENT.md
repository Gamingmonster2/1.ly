# النشر الفعلي — المرحلة الثانية

تاريخ النشر الأول: 2026-11-26. تحديث المرحلة 2: 2026-11-28. الحساب: `safealigoog@gmail.com`.

## الروابط الحية

| المورد | الرابط / المعرّف |
|---|---|
| التطبيق + API (نفس الأصل) | https://1ly-edge.safealigoog.workers.dev |
| فحص الصحة | https://1ly-edge.safealigoog.workers.dev/api/health |
| قاعدة D1 | `1ly-meta` — `cf69b673-5d9f-4b82-917d-d5158537db2c` (منطقة WEUR) |
| Durable Object | `ChatRoom` — غرفة لكل محادثة، بتخزين SQLite ونوم عند الخمول |

الواجهة والـ API على **نفس الأصل** عبر `assets` binding، لذلك لا توجد مشكلة CORS ولا حاجة لتعديل `web/config.js` عند النشر (يستخدم `window.location.origin`).

## ما تم تنفيذه

1. تفويض Cloudflare عبر المتصفح باستخدام OAuth Device Flow (`wrangler login --device`).
2. إنشاء D1 وتطبيق `migrations/0001_init.sql` عن بُعد (8 استعلامات، 5 جداول).
3. نشر الـ Worker مع ربط `DB` و`ROOMS` و`ASSETS`.
4. رفع ملفات `web/` كـ static assets (11 ملفًا؛ 7 جديدة في المرحلة 2).
5. اختبار شامل: إنشاء غرفة، اتصال WebSocket، رسالة، إيصال قراءة.
6. المرحلة 2: حضور `hello/presence`، نبزات `kind:"buzz"`، إعادة اتصال تلقائية، قائمة محادثات محلية، روابط دعوة، أيقونات PNG، PWA قابل للتثبيت.
7. بناء APK موقّع `android/build/1ly-v0.2.0.apk` (راجع [`ANDROID.md`](ANDROID.md)).
8. اختبار مباشر: `node tools/smoke-phase2.mjs` → `PASS ... presence+buzz+read+history+offline`.

آخر Worker Version ID بعد المرحلة 2: `55bc97b4-771f-4ce3-9fa8-6b59eb93acb2`.

## ملاحظات

- **R2 غير مُفعّل بعد**: إنشاء الـ bucket فشل لأن الحساب لم يفعّل R2 من لوحة Cloudflare. لا يؤثر على المرحلة الأولى؛ الربط مُعلَّق في `wrangler.toml` ويعاد تفعيله في المرحلة 5.
- **Cloudflare Pages الآن جزء من Workers**: `wrangler pages project create` أنشأ Workerًا منفصلًا بدل مشروع Pages ثابت. تم حذفه، والخدمة الفعلية هي `1ly-edge`. النشر المستقبلي: `npx wrangler deploy` من مجلد `worker/`.
- بيانات الاختبار في غرفة `dm_ali_saif` (رسائل تجريبية) موجودة في الـ Durable Object ولا تؤثر على المستخدمين الجدد.
- المعرّفات تقبل الحروف العربية واللاتينية والأرقام والبريد الإلكتروني (3–64 حرفًا)؛ المسافات تُحوَّل إلى `-`. معرّف الغرفة المُشتق يُفك ترميزه من المسار قبل التحقق، لذا تعمل الروابط العربية.

## أوامر النشر

```bash
cd worker
npx wrangler d1 execute 1ly-meta --file=../migrations/0001_init.sql --remote
npx wrangler deploy
```

للمراقبة: https://dash.cloudflare.com/ ← Workers & Pages ← `1ly-edge`.

## الخطوة التالية

- ربط نطاق مخصص (إن وُجد) وإضافة `.well-known/matrix/server` لاحقًا.
- تفعيل R2 في اللوحة ثم استئناف ربط `MEDIA` للمرحلة 5.
- إعداد Firebase Auth + FCM قبل التجربة المغلقة.
