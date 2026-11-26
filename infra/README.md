# البنية التحتية لـ Matrix (المرحلة 6)

هذه الطبقة **لا تُشغّل الآن**؛ تُجهّز هنا لتُفعّل بعد المرحلة 5.

## المتطلبات

- VM مجاني من Oracle Always Free: **Ampere ARM 2 OCPU / 12GB RAM** (الحصة الجديدة بعد أغسطس 2026).
  - استهلاك VM يعمل 24/7: 1,460 OCPU‑ساعة + 8,760 GB‑ساعة شهريًا → داخل المجاني بالكاد.
  - لا تستخدم x86 1GB؛ لا يكفي Synapse + PostgreSQL.
- نطاقك على Cloudflare + Cloudflare Tunnel (مجاني).
- مشروع Firebase نفسه (FCM) لإرسال إشعارات Sygnal.

## الخطوات

```bash
cp .env.example .env
# عدّل .env

# 1) أنشئ أول مرة فقط: يولّد /data/homeserver.yaml ومفاتيح التوقيع
docker run --rm -it \
  -v "$PWD/synapse:/data" \
  -e "SYNAPSE_SERVER_NAME=${SYNAPSE_SERVER_NAME}" \
  -e SYNAPSE_REPORT_STATS=no \
  matrixdotorg/synapse:latest generate

# 2) راجع Homeserver: انسخ homeserver.yaml.example إلى synapse/homeserver.yaml
#    ثم استبدل كلمات المرور والمفاتيح.

# 3) شغّل الكل
docker compose up -d --build
```

## Cloudflare Tunnel

وجّه `matrix.دومينك` إلى `http://localhost:8008` من لوحة Tunnel. لا حاجة لمنافذ عامة؛
Compose يربط المنافذ على `127.0.0.1` فقط.

أضف في `Pages` (أو Worker) ملفًا ثابتًا:

```text
.well-known/matrix/server
{ "m.server": "matrix.دومينك:443" }
```

## R2 ك مخزن وسائط

`Dockerfile.synapse` يثبّت `synapse-s3-storage-provider`. الإعداد في
`homeserver.yaml.example` يقرأ نفس الـ bucket الذي يستخدمه Worker، فلا تنقل ملفات عند الهجرة.

## Sygnal / FCM

انسخ `sygnal.yaml.example` إلى `sygnal/sygnal.yaml` وضع مفتاح خدمة Firebase.
بعدها يرسل Synapse الإشعارات عبر Sygnal إلى FCM بدل كود مخصص في Worker.

## تحذيرات

- لا تعرض منفذ 8008 للإنترنت مباشرة؛ Tunnel فقط.
- فعّل نسخًا احتياطيًا لحجم `postgres-data/` و`synapse/media_store`.
- ابدأ بـ allowlist للخوادم الفدرالية المعروفة قبل الفتح الكامل.
