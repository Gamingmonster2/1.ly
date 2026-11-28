# دليل التطوير

## المتطلبات

- Node.js 22+ و npm 10+
- `gh` و`git`
- Cloudflare account (للنشر فقط)
- Docker + Docker Compose (للمرحلة 6 فقط)
- مشروع Firebase واحد (Auth + FCM فقط)
- JDK 17+ وAndroid SDK (`platforms/android-35`, `build-tools/35.0.1`) للمرحلة 2 — لا Gradle مطلوب

## الإعداد المحلي

```bash
git clone https://github.com/Gamingmonster2/1.ly.git
cd 1.ly

# الواجهة
cd web && python -m http.server 8080

# Worker
cd worker
cp wrangler.toml.example wrangler.toml
npm install
npx wrangler dev

# فحص الأنواع
npx tsc --noEmit
```

## اصطلاحات الكود

- TypeScript في `worker/`، JavaScript خالص في `web/` (حتى نضيف Vite لاحقًا).
- كل ملف مصدر يبدأ بترويسة:

```ts
/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */
```

- أسماء الجداول والأعمدة: `snake_case`. أسماء الدوال: `camelCase`.
- رسائل WebSocket: `snake_case` للحقول، `type` دائمًا أول حقل.
- لا أسرار في الكود: كل شيء من `env` أو `.env` المستبعد من Git.

## قبل كل commit

```bash
git status --short
# تأكد أنه لا يوجد wrangler.toml أو .env أو node_modules
```

## تقسيم العمل بالوكلاء

| الوكيل | المسار | لا يلمس |
|---|---|---|
| backend | `worker/`, `migrations/` | `web/` |
| web | `web/` | `worker/` |
| realtime | `worker/src/realtime/` | قاعدة البيانات |
| crypto | `worker/src/crypto/`, `docs/crypto/` | الواجهة |
| devops | `infra/`, `.github/` | منطق التطبيق |
| qa | `tests/` | الكود الإنتاجي |

كل وكيل يعمل على فرع (branch) منفصل، ثم مراجعة ودمج.

## اختبار المرحلة 2

```bash
node tools/smoke-phase2.mjs
# PASS phase2 room=... presence+buzz+read+history+offline
```

للبناء المحلي للـ APK: `powershell -ExecutionPolicy Bypass -File .\android\build-apk.ps1 -Clean` (راجع `docs/ANDROID.md`).

## اختبارات مقترحة للمرحلة 1

1. فتح غرفة من جهازين → وصول الرسالة للطرفين.
2. قطع الإنترنت عن طرف وإعادته → استلام الرسائل المحفوظة.
3. إرسال 100 رسالة سريعة → لا تضياع ولا تكرار.
4. تجاوز طول الرسالة → رفض مع رسالة واضحة.
5. فتح `/api/health` → استجابة 200.

## لا تفعل

- لا تستخدم اسم WhatsApp أو شعاره أو ألوانه الرسمية.
- لا ترفع `.env` أو `wrangler.toml`.
- لا تفعّل Cloud Functions في Firebase (يحتاج Blaze).
- لا تستخدم KV لتخزين الرسائل.
- لا تستقبل WebSocket في DO بـ `server.accept()`؛ استخدم `ctx.acceptWebSocket()`.
