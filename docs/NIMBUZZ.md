# Nimbuzz (نيمبز): ما كان وكيف نستفيد منه

## الإجابة المختصرة

التطبيق الذي وصفته هو على الأرجح **Nimbuzz** (نيمبز / نيم باز)، لا واتساب ولا فايبر.
كان تطبيقًا مبكرًا للهواتف (Nokia Symbian S60 وJava ME) والكمبيوتر، يجمع محادثة فورية + حضور + مكالمات صوت + مؤتمرات + SMS + تجميع شبكات أخرى في تطبيق واحد.

> ملاحظة: كان له منافسون قريبون في تلك الفترة مثل **Fring** و**Talkster** و**Vyke** و**iSkoot**، لكن وصف "نيم باز ... اتصال صوتي وفيديو ورسائل ... استخدمته مع أشخاص في الصين" يطابق Nimbuzz تحديدًا، خاصة أن خدمته كانت تعمل في More than 180 country وتوفّر وصولًا من الأسواق الناشئة.

## أدلة أرشيفية

| التاريخ | المصدر | ما قاله |
|---|---|---|
| 22 أغسطس 2006 | [TechCrunch](https://techcrunch.com/2006/08/22/nimbuzz-releases-full-featured-mobile-communication-software/) | إطلاق خدمة مجانية: IM مع MSN وGoogle Talk، رسائل جماعية، SMS رخيص، مكالمات، و"buzz" (نبزة) لتنبيه جهة اتصال. |
| 25 أكتوبر 2006 | [Wayback Machine](https://web.archive.org/web/20061116024747/www.nimbuzz.com/community) | إصدار عميل Windows 0.9.49 وموبايل 0.8.49 مع **Groups** وGroup Chat وGroup Message. |
| 16 يناير 2007 | [TechCrunch](https://techcrunch.com/2007/01/16/nimbuzz-talk-launches-connects-mobiles-and-pcs/) | صوت، حضور (presence)، مكالمات جماعية، SMS بين الموبايل والكمبيوتر؛ مكالمات Nimbuzz-to-Nimbuzz بتعرفة محلية. |
| 12 مايو 2008 | [TechCrunch](https://techcrunch.com/2008/05/12/nimbuzz-aims-at-mobile-and-social-network-aggregation-to-turn-the-screw-on-skype/) | عملاء Java وSymbian لأكثر من 500 جهاز، أكثر من 50 دولة، ملفات وصور، وتجميع Skype/MSN/GTalk/Yahoo/AIM/Jabber/ICQ وشبكات اجتماعية. |
| 16 يوليو 2008 | [VoIP Insider](https://www.voipsupply.com/blog/voip-insider/nimbuzz-leveraging-asterisk-openser-and-other-oss-technologies/) | مقابلة مع المدير التنفيذي: المنصة تستخدم **Asterisk** و**OpenSER** للصوت و**Jabber/Openfire** للمراسلة، مع تقنيات مملوكة حولها. |
| 1 سبتمبر 2009 | [XMPP Jingle blog](http://xmppjingle.blogspot.com/2009/09/how-to-use-your-sip-server-with-nimbuzz.html) | عميل Nimbuzz عميل **XMPP Jingle**؛ يمكن ربطه بخادم SIP؛ يحتاج TCP/5222 وUDP/RTP وRTP proxy خلف NAT. |
| 2025 | [Wikipedia](https://en.wikipedia.org/wiki/Nimbuzz) | رسائل XMPP، صور، موقع، مجموعات، VoIP، خدمة NimbuzzOut إلى الهاتف الأرضي/الخلوي، ودعم حساب SIP خارجي. |

أرشيفات قابلة للتصفح:
- [Internet Archive — Nokia New Series 2008](https://archive.org/details/nokia-new-series-2008): مجموعة برامج SIS/JAR لهواتف Nokia.
- [theAAM — Nimbuzz Collection](http://www.theaam.xtgem.com/myhome/sub/download/nimbuzz_collection.htm): نسخ قديمة من عملاء Java وSymbian.
- [kiaans/Nimbuzz-Invader](https://github.com/kiaans/Nimbuzz-Invader) و[ajsb85/instantbird-protocol-nimbuzz](https://github.com/ajsb85/instantbird-protocol-nimbuzz): محاولات بحثية حول بروتوكول العميل، لا مصدرًا موثوقًا للإنتاج.

## كيف كان يعمل فعليًا؟

```text
[عميل Symbian/Java/Windows]
        │ XMPP + Jingle (TCP 5222)
        ▼
[Jabber / Openfire]  ──► حضور + رسائل + مجموعات
        │
        ▼
[Asterisk + OpenSER] ──► صوت/مؤتمرات + RTP proxy
        │
        ▼
[بوابات MSN/GTalk/Yahoo/ICQ/SIP] + [NimbuzzOut إلى PSTN]
```

النقطة المهمة: لم يكن "بروتوكولًا سحريًا جديدًا" بالكامل؛ كان **دمجًا ذكيًا لمعايير مفتوحة** (XMPP/Jingle/SIP/RTP) مع بوابات شبكات وأرقام محلية. هذه هي البنية التي يمكننا إعادة بنائها اليوم بمنصات مجانية وبمعايير حديثة.

## ما نأخذه منه في 1.ly (بلا علامته التجارية)

| فكرة Nimbuzz | مقابلها عندنا | الحالة |
|---|---|---|
| Buddy list + presence | قائمة محادثات محلية + إطار `presence` عبر WebSocket | ✅ المرحلة 2 |
| Buzz لتنبيه غير المتصل | زر «نبزة» + اهتزاز الجهاز + رسالة مميزة | ✅ المرحلة 2 (بدون FCM بعد) |
| Group chat | غرف `grp_*` في D1/DO ثم Matrix | جاهز جزئيًا |
| صوت/فيديو | WebRTC + إشارات + TURN | المرحلة 4 |
| ملفات وصور | R2 بروابط مؤقتة | المرحلة 5 |
| تجميع شبكات أخرى | Matrix Appservice/bridges + خدمات ليبيا المحلية | المرحلة 7 |
| PSTN/USSD بوابة محلية | appservice منفصل، لا نلمس فواتير SMS مباشرة | المرحلة 7 |

## ما لا نفعله

- لا نستخدم اسم Nimbuzz أو شعاره أو بروتوكوله المملوك في الواجهة أو الكود.
- لا نبني XMPP مملوكًا من الصفر؛ Matrix وWebRTC يوفّران المعايير الحديثة مجانًا.
- لا نكرّر خطأ الاعتماد على أرقام محلية مدفوعة في ليبيا قبل وجود اتفاق SMS محلي.

**الخلاصة:** Nimbuzz أثبت أن التجربة التي تتذكرها ممكنة بمكوّنات مفتوحة؛ نحن نعيد بناء الفكرة ببنية 2026: PWA + Cloudflare + WebRTC + Matrix.
