# 1.ly — نظام اتصالات مجاني مفتوح المصدر

> **الحالة الحالية:** النسخة الثانية منشورة وتعمل على https://1ly-edge.safealigoog.workers.dev
> (نص + WebSocket + إيصالات + حضور + نبزات + PWA قابل للتثبيت + APK للتثبيت الجانبي).
> المكالمات والملفات والتشفير طرفًا بطرف في مراحل لاحقة.
> تفاصيل النشر في [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)، والأندرويد في [`docs/ANDROID.md`](docs/ANDROID.md)،
> والخلفية التاريخية في [`docs/NIMBUZZ.md`](docs/NIMBUZZ.md).
>
> **الرخصة:** MPL-2.0 — موجودة في [`LICENSE`](LICENSE). لا تغيّرها دون موافقة صاحب المستودع.

## الفكرة

بناء نظام اتصالات يشبه تجربة واتساب من حيث **السلوك** (اتصال دائم، إيصالات تسليم، محادثات، مكالمات، ملفات، تشفير)،
وليس من حيث **العلامة التجارية**. المشروع مستقل تمامًا ولا يستخدم اسم أو شعار واتساب/ميتا.

الهدف ليس تقليد حجم واتساب (Erlang + Mnesia + FunXMPP)، بل الحصول على نفس النتيجة ببنية مجانية قابلة للتوسع التدريجي.

## لماذا هذا الدمج؟

| الطبقة | الدور | السبب |
|---|---|---|
| **Cloudflare** | PWA، Worker، Durable Objects، D1، R2، Realtime TURN/SFU، Tunnel | حصة مجانية واسعة + أقرب نقاط شبكة إلى ليبيا (القاهرة/روما/مالطا) |
| **Firebase** | Authentication (بريد/اسم مستخدم) + FCM فقط | تسجيل مجاني وإشعارات مجانية بلا Firestore ولا Cloud Functions مدفوعة |
| **Matrix / Synapse** | الغرف، التاريخ، التشفير Olm/Megolm، الفدرالية، البوتات | بروتوكول مفتوح وجاهز بدل كتابة Signal Protocol من الصفر |

القاعدة الذهبية: **كل نظام يفعل شيئًا واحدًا**. لا نكرّر الرسائل في Firestore وD1 وSynapse في نفس الوقت.

## المعمارية

```mermaid
flowchart LR
    A[PWA / TWA-APK] -->|WebSocket + REST| B[Cloudflare Worker]
    B --> C[Durable Object لكل غرفة]
    B --> D[(D1: مستخدمون/غرف/بيانات وصفية)]
    B --> E[(R2: وسائط Synapse والملفات)]
    B --> F[Firebase Auth + FCM]
    B --> G[Cloudflare Realtime TURN/SFU]
    C --> H[Synapse على Oracle Free]
    H --> I[(PostgreSQL)]
    H --> J[Sygnal] --> F
    H --> E
    H -.Cloudflare Tunnel.-> B
```

## المراحل (ملخص)

| المرحلة | الناتج |
|---|---|
| 1 | محادثة نصية 1:1 على الويب (Cloudflare + Firebase Auth/FCM) |
| 2 | ✅ PWA قابل للتثبيت + APK موقّع + حضور + نبزات + روابط دعوة |
| 3 | تجربة مغلقة 20–50 مستخدمًا |
| 4 | مكالمات صوت/فيديو 1:1 عبر WebRTC + TURN |
| 5 | صور وملفات على R2 |
| 6 | رفع المحادثة إلى Synapse + تفعيل E2EE (Megolm) + جسر الهوية |
| 7 | الفدرالية + بوتات + ربط الخدمات المحلية في ليبيا |
| 8 | تأمين ونشر على Google Play |

التفاصيل في [`docs/ROADMAP.md`](docs/ROADMAP.md) و[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## التكلفة

الإنترنت والسحابة **$0** في البداية. أول مصروف حقيقي هو `Google Play = $25` مرة واحدة + نطاق ~$10/سنة.
الحدود التي تبدأ عندها الفاتورة موثّقة في [`docs/COSTS.md`](docs/COSTS.md).

## هيكل المستودع

```text
worker/     Cloudflare Worker + Durable Object (TypeScript)
web/        واجهة PWA (HTML/CSS/JS خالص + أيقونات PNG)
android/    غلاف WebView موقّع لبناء APK بدون Gradle
tools/      مولّد الأيقونات (Python بدون حزم خارجية)
infra/      Synapse + PostgreSQL + Sygnal (Docker Compose)
docs/       معمارية، قرارات، خطة، تكلفة، تطوير، أندرويد، Nimbuzz
migrations/ مخطط D1 الأولي
```

## التشغيل السريع

```bash
# 1) الواجهة
cd web
python -m http.server 8080
# افتح http://localhost:8080

# 2) الـ Worker
cd worker
cp wrangler.toml.example wrangler.toml   # ضع معرّف D1 الحقيقي
npm install
npx wrangler dev

# النشر: npx wrangler deploy   (راجع docs/DEPLOYMENT.md)

# 3) APK أندرويد (اختياري — يعتمد على الرابط المنشور)
powershell -ExecutionPolicy Bypass -File ..\android\build-apk.ps1 -Clean
adb install -r ..\android\build\1ly-v0.2.0.apk

# 4) Synapse (اختياري في المرحلة 6)
cd infra/matrix
cp .env.example .env
# عدّل .env ثم: docker compose up -d
```

> ملاحظة: `wrangler.toml` و`.env` محددات محلية ويجب ألا ترفع إلى Git. تم استبعادها في `.gitignore`.

## المساهمة

- ابدأ بقراءة [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).
- كل ملف مصدر يحوي ترويسة `SPDX-License-Identifier: MPL-2.0`.
- لا تستخدم أسماء أو أصول واتساب/ميتا في الواجهة أو المستودع.
- اكتب أي قرار معماري جديد في [`docs/DECISIONS.md`](docs/DECISIONS.md) قبل تنفيذه.

## تنويه قانوني

هذا المشروع **غير تابع** لشركة Meta أو WhatsApp ولا يستخدم أيًا من علاماتها التجارية.
الاسم `1.ly` واسم النطاق النهائي سيُختار لاحقًا. الرخصة لا تمنح أي حق في علامات واتساب أو ميتا أو أي طرف ثالث.
