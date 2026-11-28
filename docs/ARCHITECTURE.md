# المعمارية التفصيلية

## 1) المبادئ

1. **مصدر حقيقة واحد للرسائل:** D1/DO-SQLite في المراحل 1–5، ثم Synapse/PostgreSQL في المرحلة 6.
2. **لا تكرار وظيفي:** Firebase لا يخزّن رسائل؛ Cloudflare لا يبني بروتوكول تشفير؛ Synapse لا يستضاف على Worker.
3. **WebSockets بنوم:** أي اتصال طويل يُقبل عبر Hibernation API.
4. **كل شيء قابل للاستبدال:** طبقة `IntegrationsAdapter` للخدمات المحلية، و`getRoomStub()` لتغيير مكان تخزين الغرفة.

## 2) تدفق الرسالة (المرحلة 1–5)

```text
العميل → POST /api/rooms        (ينشئ غرفة في D1)
العميل → GET  /api/rooms/:id/ws (WebSocket عبر Worker → Durable Object)
العميل → {type:"message", body, clientId}
        ↓
Durable Object:
  - يخزّن الرسالة في SQLite الخاص به
  - يبثّها لكل WebSockets الأخرى في نفس الغرفة
  - يرسل إيصال {type:"ack", id} للمرسل
العميل → {type:"read", id} → إيصال قراءة
```

### لماذا Durable Object لكل غرفة؟

- التوجيه في الذاكرة وفي نفس الجهاز مع قاعدة البيانات → زمن منخفض.
- عزل الأعطال: غرفة لا تؤثر على غيرها.
- النوم عند الخمول يحفظ حصة `13,000 GB‑s/يوم`.

### شكل الرسالة على السلك

```json
{ "type": "message", "id": "cuid", "roomId": "...", "sender": "...", "body": "...", "ts": 1730000000000 }
{ "type": "ack", "id": "cuid", "ts": 1730000000001 }
{ "type": "read", "id": "cuid", "by": "...", "ts": 1730000000002 }
```

في المرحلة 2 أضفنا إطارات الحضور والنبزة:

```json
{ "type": "hello", "userId": "سيف" }
{ "type": "presence:list", "users": ["سيف", "علي"] }
{ "type": "presence", "userId": "علي", "state": "online" }
{ "type": "message", "id": "cuid", "sender": "سيف", "body": "أرسلتَ نبزة", "kind": "buzz" }
```

الحضور حالة مؤقتة تُحفظ في `serializeAttachment` لكل WebSocket؛ النبزة تُخزّن كرسالة عادية بعمود `kind` داخل SQLite الخاص بالغرفة. لا يوجد نظام إشعار خارجي بعد.

الرسائل **ليست** E2EE في المراحل 1–5. تُوسم في الواجهة بـ "TLS فقط".

## 3) قاعدة البيانات (D1 — المراحل 1–5)

المخطط في [`migrations/0001_init.sql`](../migrations/0001_init.sql):

- `users` — يعكس Firebase UID، لا كلمة مرور محلية.
- `rooms` — غرفة 1:1 أو مجموعة.
- `room_members` — عضوية الغرف.
- `media_objects` — سجل ملفات R2 (الملف نفسه في R2).

## 4) الهوية (Firebase ↔ Worker ↔ Matrix)

```text
[Firebase Auth] --ID token--> [Worker يتحقق من التوقيع]
        ↓                              ↓
   uid, email                 @uid:دومينك
                                      ↓
                       [Synapse admin/JWT login] → matrix token
```

- المستخدم لا يرى إلا تسجيلًا واحدًا.
- الخريطة `firebase_uid → matrix_user_id` تُحفظ في D1 ثم تُنسخ إلى Synapse.
- عند المرحلة 6 يصبح Synapse هو مصدر هوية المحادثة بينما Firebase يبقى لتسجيل الدخول والإشعارات.

## 5) الإشعارات

- العميل يسجّل FCM token عبر `/api/push/register`.
- قبل المرحلة 6: Worker يرسل إشعارًا عند وجود رسالة لمستخدم غير متصل (عبر FCM HTTP v1).
- بعد المرحلة 6: Synapse → **Sygnal** → FCM. لا حاجة إلى كود إشعار مخصص في Worker.

## 6) الوسائط

- كل ملف يُرفع إلى R2 بمفتاح `media/<uid>/<sha256>`.
- قاعدة `media_objects` تحفظ contentType والحجم والمالك.
- Synapse يقرأ نفس الـ bucket عبر `synapse-s3-storage-provider`، فلا تنقل ملفات عند الهجرة.
- حد الحجم الأولي: 25 MiB (يتوافق مع حد أصل Pages؛ الأكبر يذهب مباشرة إلى R2).

## 7) المكالمات

```text
[طرف A] ─offer/answer/ICE─► [Worker/DO إشارات] ─► [طرف B]
        └────── media ──────► [Cloudflare Realtime TURN]
```

- بيانات TURN قصيرة العمر تُولّد من Worker (TTL ~240s)، ولا توضع في الكود.
- مجموعة صغيرة: P2P + TURN. مجموعة كبيرة: SFU (Cloudflare Realtime أو LiveKit على VM).
- التشفير الإعلامي (SRTP) يبقى كما هو في WebRTC حتى لو كانت الرسائل غير E2EE.

## 8) الفدرالية والربط المحلي

- `matrix.دومينك` خلف Cloudflare Tunnel.
- ملف `.well-known/matrix/server` على Pages يوجّه `:8448` إلى `:443`.
- البداية بـ allowlist لسيرفرات معروفة، ثم فتح تدريجي.
- رابط الخدمات المحلية في ليبيا عبر **Matrix Appservice**: بوابة SMS، دليل أعمال، خدمة عملاء. لا تكامل صلب في العميل.

## 9) الهجرة إلى Synapse (المرحلة 6)

1. شغّل Synapse + Postgres + Sygnal واختبر تسجيل مستخدم تجريبي.
2. فعّل `s3_storage_provider` على نفس R2 bucket.
3. اربط Firebase UID بحساب Matrix (ADR-0001).
4. **dual-write** لفترة قصيرة: Worker يكتب في D1 ويرسل نفس الحدث إلى Synapse عبر appservice.
5. تحقق من تطابق الرسائل، ثم اجعل Synapse مصدر القراءة، وD1 أرشيفًا للقراءة فقط.
6. فعّل تشفير الغرفة (Megolm) وأظهر شارة "مشفر طرفًا بطرف".

## 10) الأمن والحدود

- rate limit لكل uid على Worker (KV للعدّاد فقط).
- تحقق من طول الرسالة ونوعها قبل البث.
- لا تُعرض رسائل المستخدمين للمشرفين بعد تفعيل E2EE.
- تنبيه عند 80% من أي حصة مجانية.
- سياسة خصوصية توضح: البيانات على Synapse في VM، الوسائط على R2، ولا شيء لدى ميتا/واتساب.
