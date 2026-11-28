# أندرويد — المرحلة الثانية

## ما الذي حصلنا عليه؟

أول APK قابل للتثبيت الجانبي (sideload) يعمل كغلاف خفيف حول نسخة الويب نفسها:

- **الملف:** `android/build/1ly-v0.2.0.apk`
- **الحزمة:** `com.safealigoog.onlyly`
- **الإصدار:** `0.2.0` (versionCode `2`)
- **التوقيع:** v1 + v2 + v3، بمفتاح محلي في `android/keystore/release.jks` (غير مرفوع إلى Git)
- **SHA-256:** `8ef2cccb656085fe8dc743f770ce7f2701392296d3736b72ac5d9eb12bf09cb7`

التطبيق يحميل `https://1ly-edge.safealigoog.workers.dev/` داخل `WebView`، ويستفيد من service worker نفسه الذي يوفّر واجهة دون اتصال بعد الزيارة الأولى. لا توجد نسخة ثانية من منطق المحادثة؛ الكود واحد.

## لماذا WebView وليس TWA في هذه النسخة؟

Trusted Web Activity يحتاج ملف `/.well-known/assetlinks.json` مطابقًا لمفتاح توقيع Notarization، ومع Play App Signing يصبح المفتاح مختلفًا عن المفتاح المحلي. أردنا APKًا يعمل اليوم من جهازك دون انتظار نطاق مخصص أو Google Play.
عند المرحلة 8 يمكن تحويل الغلاف إلى TWA/AAB بنفس الرابط، مع نشر `assetlinks.json` على الـ Worker.

> لا يوجد أي استخدام لاسم أو شعار واتساب/ميتا. الاسم `1.ly` فقط.

## التثبيت على جهاز حقيقي

```powershell
# تفعيل خيار "تثبيت تطبيقات غير معروفة المصدر" على الهاتف أولًا
adb install -r android\build\1ly-v0.2.0.apk
```

أو انسخ الملف إلى الهاتف وافتحه. عند التحديث استخدم `-r` للحفاظ على البيانات المحلية (المعرّفات والمحادثات الأخيرة).

## البناء من المصدر

المتطلبات الموجودة بالفعل على هذا الجهاز:

- JDK 17 أو أحدث (`JAVA_HOME` يجب أن يشير إلى مجلد JDK لا `bin`)
- Android SDK مع `platforms/android-35` و`build-tools/35.0.1`
- لا يحتاج Gradle ولا Android Studio ولا إنترنت للاعتماديات

```powershell
# اختياري: غيّر كلمة مرور التوقيع قبل النشر الحقيقي
$env:ONLYLY_STORE_PASS = "كلمة-مرور-قوية"
$env:ONLYLY_KEY_PASS   = "كلمة-مرور-قوية"

powershell -ExecutionPolicy Bypass -File .\android\build-apk.ps1 -Clean
```

الناتج:

```text
android/build/1ly-v0.2.0.apk
android/build/build-info.json
```

إذا غيّرت كلمة مرور مفتاح موجود، احذف `android/keystore/release.jks` أو استخدم الاسم نفسه مع كلمة جديدة عبر `keytool -storepasswd`. **احتفظ بالkeystore**؛ فقدانه يعني أن التحديثات لن تُوقّع بنفس الهوية.

## الصلاحيات

- `INTERNET`: ضروري للـ WebSocket والـ API.
- `CAMERA` / `RECORD_AUDIO`: مُعلَنة مسبقًا للمرحلة 4؛ لا تُطلب إلا عند أول `getUserMedia`، والغلاف يحوّل طلب WebView إلى طلب أندرويد.runtime (الكود جاهز في `MainActivity.java`).
- `VIBRATE`: أزرار «النبزة».
- `POST_NOTIFICATIONS`: مُعلَنة للمرحلة 4/6؛ لا تُطلب الآن لأن FCM غير مفعّل.

## ما يختلف عن تطبيق أصلي بالكامل

| القدرة | الحالة |
|---|---|
| نص، حضور، نبزات، إيصالات، سجل محلي | ✅ تعمل داخل الغلاف |
| تثبيت من Play Store | ❌ لاحقًا (المرحلة 8) |
| واجهة مكالمة أصلية / Foreground service | ❌ المرحلة 4 |
| إشعارات FCM عند إغلاق التطبيق | ❌ بعد إعداد Firebase |
| مشاركة ملفات حقيقية | ❌ المرحلة 5 (product picker جاهز، التخزين لاحقًا) |

## استكشاف الأخطاء

- **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`:** التوقيع مختلف عن إصدار سابق. احذف التطبيق ثم أعد التثبيت، أو استخدم نفس الـ keystore.
- **شاشة "تعذّر التحميل":** الآن لا يوجد إنترنت أو الـ Worker متوقف. افحص `https://1ly-edge.safealigoog.workers.dev/api/health`.
- **لا يظهر زر التثبيت داخل التطبيق:** هذا طبيعي؛ التطبيق مثبّت أصلًا. زر التثبيت يظهر فقط في متصفح PWA.
